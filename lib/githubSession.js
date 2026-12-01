// ============================================
// 📁 lib/githubSession.js - GITHUB SESSION MANAGER
// 👑 Developer: 𝐀𝐍𝐍𝐔 𝐃𝐎𝐍
// 🔥 No MongoDB - Pure GitHub API
// ============================================

const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const crypto = require('crypto');

// ========== LOAD CONFIG ==========
const config = require('../settings');

// ========== GITHUB CONFIGURATION ==========
const GITHUB_TOKEN = config.GITHUB_TOKEN || process.env.GITHUB_TOKEN;
const GITHUB_REPO = config.GITHUB_REPO || process.env.GITHUB_REPO;
const GITHUB_ENABLED = !!(GITHUB_TOKEN && GITHUB_REPO);
const GITHUB_BRANCH = config.GITHUB_BRANCH || process.env.GITHUB_BRANCH || 'main';
const sessionSaveQueues = new Map();
const sessionIndexQueue = new Map();
let privateSessionRepoCheck;

if (!GITHUB_ENABLED) {
    const missing = [!GITHUB_TOKEN && 'GITHUB_TOKEN', !GITHUB_REPO && 'GITHUB_REPO'].filter(Boolean).join(', ');
    console.error(`[GitHub] Session persistence disabled; missing ${missing}.`);
}

function serializeByKey(queue, key, task) {
    const previous = queue.get(key) || Promise.resolve();
    const current = previous.catch(() => {}).then(task);
    queue.set(key, current);
    return current.finally(() => {
        if (queue.get(key) === current) queue.delete(key);
    });
}

// ========== GITHUB API HELPER ==========
const githubApi = axios.create({
    baseURL: 'https://api.github.com',
    headers: {
        'Authorization': `token ${GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
    }
});

async function hasPrivateSessionRepo() {
    if (!GITHUB_ENABLED) return false;
    if (!privateSessionRepoCheck) {
        privateSessionRepoCheck = githubApi.get(`/repos/${GITHUB_REPO}`)
            .then(response => {
                if (response.data?.private !== true) {
                    console.error('[GitHub] Session persistence blocked: GITHUB_REPO must be a private repository.');
                    return false;
                }
                return true;
            })
            .catch(error => {
                console.error('[GitHub] Session repository check failed:', error.response?.data?.message || error.message);
                return false;
            });
    }
    return privateSessionRepoCheck;
}

/**
 * 📁 Get file from GitHub
 * @param {string} path - File path in repo (e.g., "users/923XX/creds.json")
 * @returns {object|null} - Parsed JSON data or null
 */
async function getGitHubFile(path) {
    try {
        const url = `/repos/${GITHUB_REPO}/contents/${path}`;
        const response = await githubApi.get(url, {
            params: { ref: GITHUB_BRANCH }
        });
        
        if (response.data && response.data.content) {
            const content = Buffer.from(response.data.content, 'base64').toString('utf8');
            return JSON.parse(content);
        }
        return null;
    } catch (error) {
        if (error.response?.status === 404) {
            return null;
        }
        console.error('[GitHub] Get file error:', error.response?.data?.message || error.message);
        throw error;
    }
}

/**
 * 📁 Save file to GitHub (Create or Update)
 * @param {string} path - File path in repo
 * @param {object} data - Data to save
 * @param {string} message - Commit message
 * @returns {object|null} - GitHub API response
 */
async function saveGitHubFile(path, data, message) {
    try {
        // Get current file SHA if exists (for update)
        let sha = null;
        try {
            const url = `/repos/${GITHUB_REPO}/contents/${path}`;
            const response = await githubApi.get(url, {
                params: { ref: GITHUB_BRANCH }
            });
            sha = response.data.sha;
        } catch (e) {
            if (e.response?.status !== 404) throw e;
            // Confirmed absence: create a new file.
        }

        const content = Buffer.from(JSON.stringify(data, null, 2)).toString('base64');
        
        const url = `/repos/${GITHUB_REPO}/contents/${path}`;
        const payload = {
            message: message || `Update ${path}`,
            content: content,
            branch: GITHUB_BRANCH
        };
        if (sha) payload.sha = sha;

        const response = await githubApi.put(url, payload);
        
        if (response.status === 200 || response.status === 201) {
            console.log(`[GitHub] ✅ File saved: ${path}`);
            return response.data;
        }
        return null;
    } catch (error) {
        console.error(`[GitHub] Save file error (HTTP ${error.response?.status || 'network'}):`, error.response?.data?.message || error.message);
        return null;
    }
}

/**
 * 📁 Delete file from GitHub
 * @param {string} path - File path in repo
 * @param {string} message - Commit message
 * @returns {boolean} - Success status
 */
async function deleteGitHubFile(path, message) {
    try {
        // Get current file SHA
        const url = `/repos/${GITHUB_REPO}/contents/${path}`;
        const response = await githubApi.get(url, {
            params: { ref: GITHUB_BRANCH }
        });

        if (!response.data || !response.data.sha) {
            console.log(`[GitHub] File not found: ${path}`);
            return false;
        }

        const payload = {
            message: message || `Delete ${path}`,
            sha: response.data.sha,
            branch: GITHUB_BRANCH
        };

        await githubApi.delete(url, { data: payload });
        console.log(`[GitHub] ✅ File deleted: ${path}`);
        return true;
    } catch (error) {
        if (error.response?.status === 404) {
            console.log(`[GitHub] File already deleted: ${path}`);
            return true;
        }
        console.error('[GitHub] Delete file error:', error.response?.data?.message || error.message);
        return false;
    }
}

/**
 * 📁 List files in a directory
 * @param {string} directory - Directory path in repo
 * @returns {array} - List of files
 */
async function listGitHubFiles(directory) {
    try {
        const url = `/repos/${GITHUB_REPO}/contents/${directory}`;
        const response = await githubApi.get(url, {
            params: { ref: GITHUB_BRANCH }
        });
        
        if (Array.isArray(response.data)) {
            return response.data.filter(item => item.type === 'file');
        }
        return [];
    } catch (error) {
        if (error.response?.status === 404) {
            return [];
        }
        console.error('[GitHub] List files error:', error.response?.data?.message || error.message);
        return [];
    }
}

/**
 * 📁 Create directory (by creating a .gitkeep file)
 * @param {string} directory - Directory path
 * @returns {boolean} - Success status
 */
async function createGitHubDirectory(directory) {
    try {
        const path = `${directory}/.gitkeep`;
        const content = Buffer.from('').toString('base64');
        
        const url = `/repos/${GITHUB_REPO}/contents/${path}`;
        const payload = {
            message: `Create directory: ${directory}`,
            content: content,
            branch: GITHUB_BRANCH
        };

        await githubApi.put(url, payload);
        return true;
    } catch (error) {
        console.error('[GitHub] Create directory error:', error.message);
        return false;
    }
}

// ============================================
// 🔥 SESSION FUNCTIONS
// ============================================

/**
 * 💾 Save session to GitHub
 * @param {string} number - WhatsApp number
 * @param {object} creds - Credentials object
 * @returns {boolean} - Success status
 */
async function saveSessionToGitHub(number, creds) {
    if (!(await hasPrivateSessionRepo())) return false;
    return serializeByKey(sessionSaveQueues, String(number), async () => {
      try {
        const userDir = `users/${number}`;
        const path = `${userDir}/creds.json`;

        // The Contents API creates missing parent directories for nested files.
        const result = await saveGitHubFile(path, creds, `Update session for ${number}`);
        
        if (result) {
            console.log(`[GitHub] 💾 Session saved for ${number}`);
            
            // Update active sessions list
            await updateActiveSessions(number);
            return true;
        }
        return false;
    } catch (error) {
        console.error('[GitHub] Save session error:', error.message);
        return false;
      }
    });
}

/**
 * 📥 Get session from GitHub
 * @param {string} number - WhatsApp number
 * @returns {object|null} - Credentials object or null
 */
async function getSessionFromGitHub(number) {
    if (!(await hasPrivateSessionRepo())) return null;
    const path = `users/${number}/creds.json`;
    const data = await getGitHubFile(path);
    if (data) console.log(`[GitHub] 📥 Session loaded for ${number}`);
    return data;
}

/**
 * 🗑️ Delete session from GitHub
 * @param {string} number - WhatsApp number
 * @returns {boolean} - Success status
 */
async function deleteSessionFromGitHub(number) {
    if (!(await hasPrivateSessionRepo())) return false;
    try {
        const path = `users/${number}/creds.json`;
        const result = await deleteGitHubFile(path, `Delete session for ${number}`);
        
        if (result) {
            console.log(`[GitHub] 🗑️ Session deleted for ${number}`);
            await removeFromActiveSessions(number);
            return true;
        }
        return false;
    } catch (error) {
        console.error('[GitHub] Delete session error:', error.message);
        return false;
    }
}

/**
 * 📋 Update active sessions list
 * @param {string} number - WhatsApp number
 * @returns {boolean} - Success status
 */
async function updateActiveSessions(number) {
    if (!GITHUB_ENABLED) return false;
    return serializeByKey(sessionIndexQueue, 'sessions.json', async () => {
      try {
        let sessions = await getGitHubFile('sessions.json') || [];
        if (!Array.isArray(sessions)) sessions = [];
        
        if (!sessions.includes(number)) {
            sessions.push(number);
            await saveGitHubFile('sessions.json', sessions, `Add ${number} to active sessions`);
        }
        return true;
    } catch (error) {
        console.error('[GitHub] Update sessions error:', error.message);
        return false;
      }
    });
}

/**
 * 📋 Remove from active sessions
 * @param {string} number - WhatsApp number
 * @returns {boolean} - Success status
 */
async function removeFromActiveSessions(number) {
    if (!GITHUB_ENABLED) return false;
    return serializeByKey(sessionIndexQueue, 'sessions.json', async () => {
      try {
        let sessions = await getGitHubFile('sessions.json') || [];
        if (!Array.isArray(sessions)) sessions = [];
        
        sessions = sessions.filter(n => n !== number);
        await saveGitHubFile('sessions.json', sessions, `Remove ${number} from active sessions`);
        return true;
    } catch (error) {
        console.error('[GitHub] Remove sessions error:', error.message);
        return false;
      }
    });
}

/**
 * 📋 Get all active sessions
 * @returns {array} - List of numbers
 */
async function getAllSessionsFromGitHub() {
    if (!(await hasPrivateSessionRepo())) return [];
    const sessions = await getGitHubFile('sessions.json') || [];
    return Array.isArray(sessions) ? sessions : [];
}

/**
 * 🔄 Auto reconnect all sessions
 * @returns {array} - List of numbers to reconnect
 */
async function autoReconnectAllSessions() {
    if (!GITHUB_ENABLED) return [];
    try {
        const numbers = await getAllSessionsFromGitHub();
        console.log(`[GitHub] 🔄 Found ${numbers.length} sessions to reconnect`);
        return numbers;
    } catch (error) {
        console.error('[GitHub] Auto reconnect error:', error.message);
        return [];
    }
}

/**
 * 📊 Get GitHub rate limit status
 * @returns {object} - Rate limit info
 */
async function getGitHubRateLimit() {
    try {
        const response = await githubApi.get('/rate_limit');
        return response.data;
    } catch (error) {
        console.error('[GitHub] Rate limit error:', error.message);
        return null;
    }
}

/**
 * 🧹 Cleanup old sessions (optional)
 * @param {number} days - Days to keep
 * @returns {boolean} - Success status
 */
async function cleanupOldSessions(days = 30) {
    if (!GITHUB_ENABLED) return 0;
    try {
        const files = await listGitHubFiles('users');
        const now = Date.now();
        const cutoff = now - (days * 24 * 60 * 60 * 1000);
        let deleted = 0;

        for (const file of files) {
            if (file.type === 'dir') {
                const number = file.name;
                const credsPath = `users/${number}/creds.json`;
                const creds = await getGitHubFile(credsPath);
                
                if (creds && creds.timestamp) {
                    const fileTime = new Date(creds.timestamp).getTime();
                    if (fileTime < cutoff) {
                        await deleteSessionFromGitHub(number);
                        deleted++;
                    }
                }
            }
        }

        console.log(`[GitHub] 🧹 Cleaned up ${deleted} old sessions`);
        return true;
    } catch (error) {
        console.error('[GitHub] Cleanup error:', error.message);
        return false;
    }
}

// ============================================
// 📤 EXPORT
// ============================================

module.exports = {
    // ── Session Functions ──
    saveSessionToGitHub,
    getSessionFromGitHub,
    deleteSessionFromGitHub,
    getAllSessionsFromGitHub,
    autoReconnectAllSessions,
    
    // ── File Functions ──
    getGitHubFile,
    saveGitHubFile,
    deleteGitHubFile,
    listGitHubFiles,
    createGitHubDirectory,
    
    // ── Utility Functions ──
    updateActiveSessions,
    removeFromActiveSessions,
    getGitHubRateLimit,
    cleanupOldSessions
};

console.log('📁 GitHub Session Manager Loaded!');

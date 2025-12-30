/**
 * Utility class for managing tab storage.
 * Uses chrome.storage.local to persist suspended/closed tabs.
 */
class StorageUtils {
    static STORAGE_KEY = 'suspended_tabs';

    /**
     * Save a tab to storage.
     * @param {object} tab - Key tab properties (id (original), title, url, favIconUrl, timestamp).
     */
    static async saveTab(tab) {
        const tabs = await this.getSuspendedTabs();
        // Avoid duplicates by URL
        const existingIndex = tabs.findIndex(t => t.url === tab.url);
        if (existingIndex !== -1) {
            tabs[existingIndex] = { ...tabs[existingIndex], ...tab, timestamp: Date.now() };
        } else {
            tabs.push({
                ...tab,
                timestamp: Date.now(),
                id: tab.id || Date.now() // Use provided ID or generate one if missing
            });
        }
        await chrome.storage.local.set({ [this.STORAGE_KEY]: tabs });
        console.log('Tab saved:', tab.title);
    }

    /**
     * specific function to save specific tab data when a tab is closed.
     * Since we can't get full tab details in onRemoved, we rely on caching or passing data.
     * In this simplified version, we assume the background script passes the tab object it captured *before* closing
     * or we just save what we have.
     */

    /**
     * Get all suspended tabs.
     * @returns {Promise<Array>} List of tabs.
     */
    static async getSuspendedTabs() {
        const result = await chrome.storage.local.get(this.STORAGE_KEY);
        return result[this.STORAGE_KEY] || [];
    }

    /**
     * Remove a tab from storage by ID (or URL).
     * @param {string|number} tabId
     */
    static async removeTab(tabId) {
        let tabs = await this.getSuspendedTabs();
        tabs = tabs.filter(t => t.id !== tabId);
        await chrome.storage.local.set({ [this.STORAGE_KEY]: tabs });
    }

    /**
     * Clear all stored tabs.
     */
    static async clearAll() {
        await chrome.storage.local.remove(this.STORAGE_KEY);
    }
}

// Export for ES modules if needed, but for Chrome Extensions without a bundler, 
// we often just load this script first or use importScripts in SW.
// For background.js (Service Worker), we use importScripts. 
// For sidepanel, we can include it via <script>.
// To be safe for both, we can attach to globalThis if not a module.
if (typeof globalThis !== 'undefined') {
    globalThis.StorageUtils = StorageUtils;
}

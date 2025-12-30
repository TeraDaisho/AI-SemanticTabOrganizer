importScripts('lib/storage-utils.js');

const tabCache = new Map();

// Initialize cache with currently open tabs on startup
chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
        if (isValidTab(tab)) {
            tabCache.set(tab.id, tab);
        }
    });
});

function isValidTab(tab) {
    return tab.url &&
        !tab.url.startsWith('chrome://') &&
        !tab.url.startsWith('edge://') &&
        !tab.url.startsWith('about:') &&
        !tab.url.startsWith('chrome-extension://');
}

// Update cache when tab is updated
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tab.status === 'complete' && isValidTab(tab)) {
        tabCache.set(tabId, tab);
    }
});

// Capture tab selection to ensure we have the latest info
chrome.tabs.onActivated.addListener(async (activeInfo) => {
    try {
        const tab = await chrome.tabs.get(activeInfo.tabId);
        if (isValidTab(tab)) {
            tabCache.set(activeInfo.tabId, tab);
        }
    } catch (e) {
        // Ignore errors for closed tabs
    }
});

// When a tab is closed, save it to storage
chrome.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
    if (tabCache.has(tabId)) {
        const tab = tabCache.get(tabId);
        console.log('Tab closed, archiving:', tab.title);

        await StorageUtils.saveTab({
            id: Date.now().toString(), // String ID for compatibility
            originalId: tabId,
            title: tab.title,
            url: tab.url,
            favIconUrl: tab.favIconUrl
        });

        tabCache.delete(tabId);
    }
});

// Optional: Open side panel on action click (though configured in manifest usually)
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error(error));

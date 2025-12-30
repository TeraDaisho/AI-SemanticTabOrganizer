document.addEventListener('DOMContentLoaded', async () => {
    const refreshBtn = document.getElementById('refresh-btn');
    const clearAllBtn = document.getElementById('clear-all');

    refreshBtn.addEventListener('click', loadAndAnalyze);
    clearAllBtn.addEventListener('click', async () => {
        if (confirm('Clear all saved tabs history?')) {
            await StorageUtils.clearAll();
            loadAndAnalyze();
        }
    });

    // Initial load
    loadAndAnalyze();
});

async function loadAndAnalyze() {
    updateStatus('Loading...', true);

    // 1. Get Active Tab
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });

    if (!activeTab) {
        updateStatus('No active tab found.', false);
        return;
    }

    renderActiveTab(activeTab);

    // 2. Get Suspended Tabs
    const suspendedTabs = await StorageUtils.getSuspendedTabs();
    if (suspendedTabs.length === 0) {
        renderList([]);
        updateStatus('', false);
        return;
    }

    // 3. AI Analysis
    updateStatus('AI Analyzing relevance...', true);
    try {
        const rankedTabs = await rankTabsWithAI(activeTab, suspendedTabs);
        updateStatus('', false);
        renderList(rankedTabs);
    } catch (error) {
        console.error('AI Analysis failed:', error);
        updateStatus('AI failed. Showing chronological.', false);
        // Fallback: sort by timestamp
        const sorted = [...suspendedTabs].sort((a, b) => b.timestamp - a.timestamp);
        renderList(sorted);
    }
}

function updateStatus(text, isLoading) {
    const statusBox = document.getElementById('ai-status');
    const statusText = document.getElementById('status-text');

    if (!text && !isLoading) {
        statusBox.classList.add('hidden');
        return;
    }

    statusBox.classList.remove('hidden');
    statusText.textContent = text;

    const spinner = statusBox.querySelector('.spinner');
    if (isLoading) spinner.style.display = 'block';
    else spinner.style.display = 'none';
}

function renderActiveTab(tab) {
    document.getElementById('current-title').textContent = tab.title;
    const icon = document.getElementById('current-icon');
    if (tab.favIconUrl) {
        icon.innerHTML = `<img src="${tab.favIconUrl}" onerror="this.remove()">`;
    } else {
        icon.innerHTML = '📄';
    }
}

function renderList(tabs) {
    const container = document.getElementById('recommendations-list');
    container.innerHTML = '';

    if (tabs.length === 0) {
        container.innerHTML = '<div class="empty-state">No tabs found.</div>';
        return;
    }

    tabs.forEach(tab => {
        const div = document.createElement('div');
        div.className = 'tab-item';
        if (tab.score >= 80) div.classList.add('highly-relevant');

        // Favicon
        const iconHtml = tab.favIconUrl
            ? `<div class="tab-icon"><img src="${tab.favIconUrl}" onerror="this.remove()"></div>`
            : `<div class="tab-icon">📄</div>`;

        // Score badge (only if AI scored)
        const scoreHtml = tab.score !== undefined
            ? `<span class="score-badge">Relevance: ${tab.score}%</span>`
            : '';

        // Reason (only if AI provided)
        const reasonHtml = tab.reason
            ? `<div class="tab-reason" title="${tab.reason}">${tab.reason}</div>`
            : '';

        div.innerHTML = `
            ${iconHtml}
            <div class="tab-info">
                <div class="tab-title" title="${tab.title}">${tab.title}</div>
                ${reasonHtml}
                ${scoreHtml}
            </div>
        `;

        div.addEventListener('click', () => restoreTab(tab));
        container.appendChild(div);
    });
}

async function restoreTab(tab) {
    try {
        await chrome.tabs.create({ url: tab.url, active: true });
        // Remove from storage after restore
        await StorageUtils.removeTab(tab.id);
        // Reload list directly
        loadAndAnalyze();
    } catch (e) {
        console.error('Failed to open tab', e);
    }
}

/**
 * AI Logic
 */
async function rankTabsWithAI(activeTab, suspendedTabs) {
    // Check if AI is available
    if (!self.ai || !self.ai.languageModel) {
        console.warn('window.ai not found');
        return suspendedTabs.sort((a, b) => b.timestamp - a.timestamp);
    }

    const capabilities = await self.ai.languageModel.capabilities();
    if (capabilities.available === 'no') {
        console.warn('AI model not available');
        return suspendedTabs.sort((a, b) => b.timestamp - a.timestamp);
    }

    // Limit tabs to avoid token limits (e.g. top 20 most recent)
    const candidates = suspendedTabs
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 20)
        .map(t => ({ id: t.id, title: t.title }));

    const systemPrompt = `
      You are a tab organization assistant. 
      Compare the "Current Tab" with the "Candidate Tabs".
      Rank the candidates based on relevance to the current tab's topic.
      Return a JSON array of objects with keys: "id", "score" (0-100 integer), and "reason" (short Japanese string).
      Format: JSON ONLY. No markdown code blocks.
    `;

    const userPrompt = `
      Current Tab: "${activeTab.title}"
      Candidate Tabs: ${JSON.stringify(candidates)}
      
      Output JSON:
    `;

    try {
        const session = await self.ai.languageModel.create({
            systemPrompt: systemPrompt
        });

        const responseText = await session.prompt(userPrompt);
        console.log('AI Response:', responseText);

        // Clean cleanup markdown if present
        const jsonStr = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
        const results = JSON.parse(jsonStr);

        // Merge results with full tab objects
        const ranked = results.map(res => {
            const original = suspendedTabs.find(t => t.id === res.id);
            if (!original) return null;
            return { ...original, score: res.score, reason: res.reason };
        }).filter(t => t !== null);

        // Sort by score
        return ranked.sort((a, b) => b.score - a.score);

    } catch (e) {
        console.error('AI Processing Error:', e);
        // Fallback
        return suspendedTabs.sort((a, b) => b.timestamp - a.timestamp);
    }
}

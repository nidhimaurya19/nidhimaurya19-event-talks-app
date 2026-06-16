// Global State
let rawFeedData = null;
let parsedUpdates = []; // Flat list of all updates for easy filtering and statistics
let activeFilter = 'all';
let searchQuery = '';
let currentSort = 'newest';

// Elements
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const lastUpdatedText = document.getElementById('last-updated');
const feedContainer = document.getElementById('feed-container');
const releaseList = document.getElementById('release-list');
const skeletonLoading = document.getElementById('skeleton-loading');
const emptyState = document.getElementById('empty-state');
const errorState = document.getElementById('error-state');
const errorMessage = document.getElementById('error-message');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const sortSelect = document.getElementById('sort-select');
const filterChips = document.querySelectorAll('.filter-chip');
const statCards = document.querySelectorAll('.stat-card');
const resetFiltersBtn = document.getElementById('reset-filters-btn');
const retryBtn = document.getElementById('retry-btn');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const modalRefDate = document.getElementById('modal-ref-date');
const modalRefCategory = document.getElementById('modal-ref-category');
const modalRefText = document.getElementById('modal-ref-text');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const charWarning = document.getElementById('char-warning');
const hashtagBtns = document.querySelectorAll('.hashtag-btn');
const copyTweetBtn = document.getElementById('copy-tweet-btn');
const copyText = document.getElementById('copy-text');
const copyIcon = document.getElementById('copy-icon');
const shareTweetBtn = document.getElementById('share-tweet-btn');
const toast = document.getElementById('toast');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Fetch Release Notes from API
async function fetchReleaseNotes() {
    setLoadingState(true);
    try {
        const response = await fetch('/api/releases');
        const data = await response.json();
        
        if (data.success) {
            rawFeedData = data;
            processFeedData(data);
            showErrorState(false);
        } else {
            throw new Error(data.error || 'Failed to fetch release notes.');
        }
    } catch (error) {
        console.error('Fetch error:', error);
        errorMessage.textContent = error.message || 'Could not connect to the release feed. Please try again.';
        showErrorState(true);
    } finally {
        setLoadingState(false);
    }
}

// Process feed entries into flat updates list
function processFeedData(data) {
    parsedUpdates = [];
    
    // Update last updated string
    if (data.updated) {
        const updatedDate = new Date(data.updated);
        lastUpdatedText.innerHTML = `Feed updated: <span>${updatedDate.toLocaleDateString()}</span>`;
    } else {
        lastUpdatedText.innerHTML = `Feed status: <span>Active</span>`;
    }
    
    // Process entries
    data.entries.forEach(entry => {
        const entryDate = entry.date;
        const entryLink = entry.link;
        
        entry.updates.forEach((update, idx) => {
            // Uniquely identify each update
            const updateId = `${entry.id || entryDate}-${idx}`;
            
            parsedUpdates.push({
                id: updateId,
                date: entryDate,
                dateObj: parseEntryDate(entryDate),
                link: entryLink,
                type: update.type,
                typeLower: update.type.toLowerCase(),
                html: update.html,
                text: update.text
            });
        });
    });
    
    // Calculate and update stats
    calculateStats();
    
    // Render the initial list
    renderFeed();
}

// Custom parser for date strings like "June 15, 2026"
function parseEntryDate(dateStr) {
    try {
        const parsed = Date.parse(dateStr);
        if (!isNaN(parsed)) return new Date(parsed);
        
        // Fail-safe manual parsing if standard fails
        const months = {
            january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
            july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
        };
        const parts = dateStr.replace(',', '').split(' ');
        if (parts.length === 3) {
            const m = months[parts[0].toLowerCase()];
            const d = parseInt(parts[1], 10);
            const y = parseInt(parts[2], 10);
            if (m !== undefined && !isNaN(d) && !isNaN(y)) {
                return new Date(y, m, d);
            }
        }
    } catch (e) {
        console.error('Error parsing date:', dateStr, e);
    }
    return new Date(); // Fallback to current date
}

// Calculate Statistics for Dashboard
function calculateStats() {
    const total = parsedUpdates.length;
    const features = parsedUpdates.filter(u => u.typeLower === 'feature').length;
    const issues = parsedUpdates.filter(u => u.typeLower === 'issue').length;
    const others = total - (features + issues);
    
    document.getElementById('stat-total').textContent = total;
    document.getElementById('stat-features').textContent = features;
    document.getElementById('stat-issues').textContent = issues;
    document.getElementById('stat-others').textContent = others;
}

// Render Feed items with Filters & Sort & Search
function renderFeed() {
    // 1. Apply Filter
    let filtered = parsedUpdates.filter(update => {
        if (activeFilter === 'all') return true;
        if (activeFilter === 'changed') {
            // Group 'changed' with general or others for statistic matching
            return update.typeLower === 'changed' || update.typeLower === 'deprecated' || update.typeLower === 'general';
        }
        return update.typeLower === activeFilter;
    });
    
    // 2. Apply Search
    if (searchQuery) {
        const query = searchQuery.toLowerCase();
        filtered = filtered.filter(update => {
            return (
                update.text.toLowerCase().includes(query) ||
                update.type.toLowerCase().includes(query) ||
                update.date.toLowerCase().includes(query)
            );
        });
    }
    
    // 3. Apply Sort
    filtered.sort((a, b) => {
        const timeA = a.dateObj.getTime();
        const timeB = b.dateObj.getTime();
        return currentSort === 'newest' ? timeB - timeA : timeA - timeB;
    });
    
    // 4. Handle UI display based on results
    if (filtered.length === 0) {
        releaseList.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
    }
    
    emptyState.style.display = 'none';
    releaseList.style.display = 'flex';
    releaseList.innerHTML = '';
    
    // Group updates back by date for aesthetic hierarchy (if sorted newest/oldest)
    // We group consecutive items of the same date
    let currentGroupDate = '';
    let currentDayBlock = null;
    let currentUpdatesContainer = null;
    
    filtered.forEach(update => {
        if (update.date !== currentGroupDate) {
            currentGroupDate = update.date;
            
            // Create a Day Block
            currentDayBlock = document.createElement('div');
            currentDayBlock.className = 'day-block';
            
            const dayHeader = document.createElement('div');
            dayHeader.className = 'day-header';
            
            const dayTitle = document.createElement('h4');
            dayTitle.className = 'day-title';
            dayTitle.textContent = update.date;
            
            const dayLine = document.createElement('div');
            dayLine.className = 'day-line';
            
            dayHeader.appendChild(dayTitle);
            dayHeader.appendChild(dayLine);
            currentDayBlock.appendChild(dayHeader);
            
            currentUpdatesContainer = document.createElement('div');
            currentUpdatesContainer.className = 'day-updates-list';
            currentUpdatesContainer.style.display = 'flex';
            currentUpdatesContainer.style.styleFloat = 'none';
            currentUpdatesContainer.style.flexDirection = 'column';
            currentUpdatesContainer.style.gap = '1rem';
            
            currentDayBlock.appendChild(currentUpdatesContainer);
            releaseList.appendChild(currentDayBlock);
        }
        
        // Create individual card
        const card = document.createElement('div');
        card.className = `update-card card-${update.typeLower}`;
        
        // Header
        const cardMeta = document.createElement('div');
        cardMeta.className = 'card-meta';
        
        const badge = document.createElement('span');
        badge.className = `card-badge badge-${update.typeLower}`;
        badge.textContent = update.type;
        
        cardMeta.appendChild(badge);
        
        if (update.link) {
            const link = document.createElement('a');
            link.className = 'card-link';
            link.href = update.link;
            link.target = '_blank';
            link.innerHTML = `View Source <i data-lucide="external-link" style="width:14px;height:14px;"></i>`;
            cardMeta.appendChild(link);
        }
        
        card.appendChild(cardMeta);
        
        // Body Content (HTML rendered safely)
        const cardBody = document.createElement('div');
        cardBody.className = 'card-body';
        cardBody.innerHTML = update.html;
        card.appendChild(cardBody);
        
        // Actions
        const cardActions = document.createElement('div');
        cardActions.className = 'card-actions';
        
        const tweetBtn = document.createElement('button');
        tweetBtn.className = 'btn-tweet-card';
        tweetBtn.innerHTML = `<i data-lucide="twitter" style="width:14px;height:14px;"></i> Tweet update`;
        tweetBtn.addEventListener('click', () => openTweetComposer(update));
        
        cardActions.appendChild(tweetBtn);
        card.appendChild(cardActions);
        
        currentUpdatesContainer.appendChild(card);
    });
    
    // Re-trigger Lucide icons for dynamically added HTML
    lucide.createIcons();
}

// Setup all Event Listeners
function setupEventListeners() {
    // Refresh Button
    refreshBtn.addEventListener('click', fetchReleaseNotes);
    
    // Retry Button (Error State)
    retryBtn.addEventListener('click', fetchReleaseNotes);
    
    // Reset Filters Button (Empty State)
    resetFiltersBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        
        // Reset active chips
        filterChips.forEach(c => c.classList.remove('active'));
        document.querySelector('.filter-chip[data-type="all"]').classList.add('active');
        activeFilter = 'all';
        
        renderFeed();
    });
    
    // Search input
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.trim();
        if (searchQuery) {
            clearSearchBtn.style.display = 'block';
        } else {
            clearSearchBtn.style.display = 'none';
        }
        renderFeed();
    });
    
    // Clear Search Button
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        searchInput.focus();
        renderFeed();
    });
    
    // Sort Select
    sortSelect.addEventListener('change', (e) => {
        currentSort = e.target.value;
        renderFeed();
    });
    
    // Filter Chips
    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeFilter = chip.dataset.type;
            renderFeed();
        });
    });
    
    // Stat Cards (Filter shortcuts)
    statCards.forEach(card => {
        card.addEventListener('click', () => {
            const filterVal = card.dataset.filter;
            
            // Map filter value to chip dataset types
            let targetFilter = filterVal;
            if (filterVal === 'feature') targetFilter = 'feature';
            else if (filterVal === 'issue') targetFilter = 'issue';
            else if (filterVal === 'changed') targetFilter = 'changed';
            else targetFilter = 'all';
            
            // Find the matching filter chip and trigger click
            const matchingChip = document.querySelector(`.filter-chip[data-type="${targetFilter}"]`);
            if (matchingChip) {
                matchingChip.click();
            }
        });
    });
    
    // Modal Close
    closeModalBtn.addEventListener('click', closeTweetComposer);
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) closeTweetComposer();
    });
    
    // Tweet Text Area Input (Character Counter)
    tweetTextarea.addEventListener('input', updateCharCounter);
    
    // Hashtags Buttons
    hashtagBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tag = btn.dataset.tag;
            const currentText = tweetTextarea.value;
            
            // Append with appropriate space
            if (currentText.includes(tag)) return; // Avoid duplicate tags
            
            if (currentText.endsWith(' ') || currentText === '') {
                tweetTextarea.value = currentText + tag + ' ';
            } else {
                tweetTextarea.value = currentText + ' ' + tag + ' ';
            }
            tweetTextarea.focus();
            updateCharCounter();
        });
    });
    
    // Copy Tweet Button
    copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    
    // Share on Twitter Web Intent
    shareTweetBtn.addEventListener('click', shareOnTwitter);
}

// Set Loading UI State
function setLoadingState(isLoading) {
    if (isLoading) {
        refreshBtn.disabled = true;
        refreshIcon.classList.add('spin');
        skeletonLoading.style.display = 'block';
        releaseList.style.display = 'none';
        emptyState.style.display = 'none';
        errorState.style.display = 'none';
    } else {
        refreshBtn.disabled = false;
        refreshIcon.classList.remove('spin');
        skeletonLoading.style.display = 'none';
    }
}

// Show Error UI State
function showErrorState(isError) {
    if (isError) {
        errorState.style.display = 'flex';
        releaseList.style.display = 'none';
        emptyState.style.display = 'none';
    } else {
        errorState.style.display = 'none';
    }
}

// Open Tweet Composer Modal
function openTweetComposer(update) {
    // Populate Modal Meta Context
    modalRefDate.textContent = update.date;
    modalRefCategory.textContent = update.type;
    modalRefCategory.className = `category-badge badge-${update.typeLower}`;
    modalRefText.textContent = update.text;
    
    // Construct default Tweet Template
    const emojiMap = {
        feature: '🚀',
        issue: '⚠️',
        deprecated: '🛑',
        changed: '⚙️',
        general: '📢'
    };
    
    const emoji = emojiMap[update.typeLower] || '📢';
    const cleanText = update.text;
    
    // Limit note body text for standard tweet
    let noteText = cleanText;
    if (noteText.length > 150) {
        noteText = noteText.substring(0, 147) + '...';
    }
    
    let defaultTweet = `${emoji} BigQuery ${update.type} (${update.date}):\n\n"${noteText}"\n\n`;
    if (update.link) {
        defaultTweet += `Details: ${update.link}\n`;
    }
    
    defaultTweet += `#BigQuery #GCP`;
    
    tweetTextarea.value = defaultTweet;
    tweetModal.style.display = 'flex';
    
    // Focus and select textarea
    tweetTextarea.focus();
    updateCharCounter();
}

// Close Tweet Composer Modal
function closeTweetComposer() {
    tweetModal.style.display = 'none';
}

// Update Character Counter
function updateCharCounter() {
    const count = tweetTextarea.value.length;
    charCounter.textContent = `${count} / 280`;
    
    if (count > 280) {
        charCounter.classList.add('error');
        charWarning.style.display = 'block';
    } else {
        charCounter.classList.remove('error');
        charWarning.style.display = 'none';
    }
}

// Copy composed Tweet to Clipboard
function copyTweetToClipboard() {
    const textToCopy = tweetTextarea.value;
    
    navigator.clipboard.writeText(textToCopy).then(() => {
        // Toggle Toast Notification
        toast.style.display = 'flex';
        
        // Temporarily change copy button UI
        copyText.textContent = 'Copied!';
        copyIcon.setAttribute('data-lucide', 'check');
        lucide.createIcons();
        
        setTimeout(() => {
            toast.style.display = 'none';
            copyText.textContent = 'Copy Text';
            copyIcon.setAttribute('data-lucide', 'copy');
            lucide.createIcons();
        }, 2500);
    }).catch(err => {
        console.error('Failed to copy text: ', err);
    });
}

// Share Composed Tweet on Twitter/X using Web Intent
function shareOnTwitter() {
    const text = tweetTextarea.value;
    const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(twitterIntentUrl, '_blank');
}

// Version display
let appVersion = '1.5.0';
let messagePollingInterval = null;
let qrPollingInterval = null;
let currentSource = 'sjc';
let cachedGoldData = {};

// ===== GOLD PRICES =====

async function fetchAllGoldPrices() {
    const worldGoldContent = document.getElementById('worldGoldContent');
    const goldPricesContent = document.getElementById('goldPricesContent');
    const updateTimeElement = document.getElementById('updateTime');
    const versionElement = document.getElementById('version');

    // Show loading
    if (worldGoldContent) worldGoldContent.innerHTML = `<div class="skeleton-row"></div>`;
    if (goldPricesContent) goldPricesContent.innerHTML = `<div class="loading-skeleton"><div class="skeleton-row"></div><div class="skeleton-row"></div></div>`;

    try {
        // Fetch world gold price
        const worldResponse = await fetch('/api/gold-price-world');
        const worldResult = await worldResponse.json();

        if (worldResult.success) {
            renderWorldGold(worldResult);
        }

        // Fetch current source gold price
        await fetchSourceGoldPrice(currentSource);

        if (worldResult.version) {
            appVersion = worldResult.version;
            if (versionElement) versionElement.textContent = `v${appVersion}`;
        }

        if (updateTimeElement) {
            updateTimeElement.innerHTML = `
                <span class="pulse"></span>
                Cập nhật: ${new Date().toLocaleString('vi-VN')}
            `;
        }
    } catch (error) {
        console.error('Error:', error);
        if (goldPricesContent) goldPricesContent.innerHTML = `<div class="no-data"><h3>❌ Lỗi kết nối</h3></div>`;
    }
}

function renderWorldGold(result) {
    const worldGoldContent = document.getElementById('worldGoldContent');
    if (!worldGoldContent) return;

    const data = result.data;
    const changeClass = data.change24h && data.change24h.startsWith('-') ? 'down' : 'up';
    const changeIcon = changeClass === 'up' ? '📈' : '📉';

    worldGoldContent.innerHTML = `
        <div class="world-gold-item">
            <div class="label">XAU/USD</div>
            <div class="value">${data.xauUsd || 'N/A'}</div>
        </div>
        <div class="world-gold-item">
            <div class="label">Quy đổi VNĐ/Lượng</div>
            <div class="value">${data.xauVndPerLuong || 'N/A'}</div>
        </div>
        <div class="world-gold-item">
            <div class="label">24h ${changeIcon}</div>
            <div class="change ${changeClass}">${data.change24h || 'N/A'}</div>
        </div>
    `;
}

async function fetchSourceGoldPrice(source) {
    const goldPricesContent = document.getElementById('goldPricesContent');
    const heroSection = document.getElementById('heroSection');
    currentSource = source;

    // Update tab active state
    document.querySelectorAll('.source-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.source === source);
    });

    if (heroSection) heroSection.innerHTML = `<div class="skeleton-hero"></div>`;
    if (goldPricesContent) goldPricesContent.innerHTML = `<div class="loading-skeleton"><div class="skeleton-row"></div></div>`;

    try {
        const response = await fetch(`/api/gold-prices/${source}`);
        const result = await response.json();

        if (result.success && result.data && result.data.length > 0) {
            cachedGoldData[source] = result.data;
            renderHeroSection(result.data, result.source);
            renderGoldTable(result.data, result.source);
        } else {
            if (heroSection) heroSection.innerHTML = '';
            if (goldPricesContent) {
                goldPricesContent.innerHTML = `<div class="no-data"><p>Không có dữ liệu cho nguồn ${result.source || source}</p></div>`;
            }
        }
    } catch (error) {
        console.error('Error fetching source:', error);
        if (heroSection) heroSection.innerHTML = '';
        if (goldPricesContent) {
            goldPricesContent.innerHTML = `<div class="no-data"><p>Lỗi tải dữ liệu</p></div>`;
        }
    }
}

function renderHeroSection(data, sourceName) {
    const heroSection = document.getElementById('heroSection');
    if (!heroSection) return;

    // Find main prices
    let miengPrice = null;
    let nhanPrice = null;

    for (const item of data) {
        const type = item.type.toLowerCase();
        if (!miengPrice && (type.includes('sjc') || type.includes('miếng') || type.includes('9999')) && !type.includes('nhẫn')) {
            miengPrice = item;
        }
        if (!nhanPrice && type.includes('nhẫn')) {
            nhanPrice = item;
        }
    }

    // If no specific match, use first two items
    if (!miengPrice && data.length > 0) miengPrice = data[0];
    if (!nhanPrice && data.length > 1) nhanPrice = data[1];

    heroSection.innerHTML = `
        <div class="hero-prices">
            <div class="price-box mieng">
                <div class="price-box-header">
                    <span class="price-box-icon">🏆</span>
                    <span class="price-box-title">${miengPrice ? miengPrice.type : 'Vàng Miếng'}</span>
                </div>
                <div class="price-values">
                    <div class="price-item">
                        <span class="price-label buy">Mua vào</span>
                        <span class="price-value buy">${miengPrice ? miengPrice.buy : 'N/A'}</span>
                    </div>
                    <div class="price-item">
                        <span class="price-label sell">Bán ra</span>
                        <span class="price-value sell">${miengPrice ? miengPrice.sell : 'N/A'}</span>
                    </div>
                </div>
            </div>
            <div class="price-box nhan">
                <div class="price-box-header">
                    <span class="price-box-icon">💍</span>
                    <span class="price-box-title">${nhanPrice ? nhanPrice.type : 'Vàng Nhẫn'}</span>
                </div>
                <div class="price-values">
                    <div class="price-item">
                        <span class="price-label buy">Mua vào</span>
                        <span class="price-value buy">${nhanPrice ? nhanPrice.buy : 'N/A'}</span>
                    </div>
                    <div class="price-item">
                        <span class="price-label sell">Bán ra</span>
                        <span class="price-value sell">${nhanPrice ? nhanPrice.sell : 'N/A'}</span>
                    </div>
                </div>
            </div>
        </div>
        <div class="source-badge">${sourceName}</div>
    `;
}

function renderGoldTable(data, sourceName) {
    const goldPricesContent = document.getElementById('goldPricesContent');
    if (!goldPricesContent) return;

    let tableHTML = `
        <table class="gold-table">
            <thead>
                <tr>
                    <th>Loại vàng (${sourceName})</th>
                    <th>Mua vào</th>
                    <th>Bán ra</th>
                </tr>
            </thead>
            <tbody>
    `;

    data.forEach(item => {
        tableHTML += `
            <tr>
                <td>${item.type}</td>
                <td>${item.buy}</td>
                <td>${item.sell}</td>
            </tr>
        `;
    });

    tableHTML += `</tbody></table>`;
    goldPricesContent.innerHTML = tableHTML;
}

// Initialize source tab handlers
function initSourceTabs() {
    document.querySelectorAll('.source-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            fetchSourceGoldPrice(tab.dataset.source);
        });
    });
}

// ===== ZALO FUNCTIONS =====

async function checkZaloStatus() {
    try {
        const response = await fetch('/api/zalo/status');
        const result = await response.json();
        updateZaloUI(result.isLoggedIn, result.isLoggingIn, result.qrPath);
    } catch (error) {
        console.error('Error checking Zalo status:', error);
    }
}

function updateZaloUI(isLoggedIn, isLoggingIn, qrPath) {
    const statusElement = document.getElementById('zaloStatus');
    const loginBtn = document.getElementById('zaloLoginBtn');
    const sendGoldBtn = document.getElementById('sendGoldBtn');
    const qrContainer = document.getElementById('qrContainer');
    const qrImage = document.getElementById('qrImage');

    if (!statusElement || !loginBtn) return;

    if (isLoggedIn) {
        statusElement.innerHTML = `<span class="status-dot online"></span><span>Đã đăng nhập</span>`;
        loginBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg><span>Đăng xuất</span>`;
        loginBtn.classList.add('logout');
        loginBtn.disabled = false;
        loginBtn.onclick = handleZaloLogout;
        loginBtn.onclick = handleZaloLogout;
        if (sendGoldBtn) sendGoldBtn.style.display = 'flex';
        const sendSilverBtn = document.getElementById('sendSilverBtn');
        if (sendSilverBtn) sendSilverBtn.style.display = 'flex';
        if (qrContainer) qrContainer.style.display = 'none';
        stopQRPolling();
        startMessagePolling();
    } else if (isLoggingIn) {
        statusElement.innerHTML = `<span class="status-dot connecting"></span><span>Đang chờ quét QR...</span>`;
        loginBtn.disabled = true;
        loginBtn.innerHTML = `<span>Đang chờ quét...</span>`;

        if (qrPath && qrContainer && qrImage) {
            qrContainer.style.display = 'block';
            qrImage.innerHTML = `<img src="${qrPath}" alt="QR Code" onerror="this.style.display='none'">`;
        } else if (qrContainer && qrImage) {
            qrContainer.style.display = 'block';
            qrImage.innerHTML = `<div style="padding: 2rem; color: var(--text-secondary);">Đang tạo mã QR...</div>`;
        }
    } else {
        statusElement.innerHTML = `<span class="status-dot offline"></span><span>Chưa đăng nhập</span>`;
        loginBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 7h.01M7 12h.01M7 17h.01M12 7h.01M12 12h.01M12 17h.01M17 7h.01M17 12h.01M17 17h.01"/></svg><span>Đăng nhập Zalo</span>`;
        loginBtn.classList.remove('logout');
        loginBtn.disabled = false;
        loginBtn.onclick = handleZaloLogin;
        loginBtn.onclick = handleZaloLogin;
        if (sendGoldBtn) sendGoldBtn.style.display = 'none';
        const sendSilverBtn = document.getElementById('sendSilverBtn');
        if (sendSilverBtn) sendSilverBtn.style.display = 'none';
        if (qrContainer) qrContainer.style.display = 'none';
        stopQRPolling();
        stopMessagePolling();
    }
}

async function handleZaloLogin() {
    const loginBtn = document.getElementById('zaloLoginBtn');
    if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.innerHTML = `<span>Đang kết nối...</span>`;
    }

    try {
        const response = await fetch('/api/zalo/login', { method: 'POST' });
        const result = await response.json();

        if (result.success) {
            startQRPolling();
        } else {
            alert('Lỗi: ' + (result.error || 'Không thể kết nối'));
            if (loginBtn) {
                loginBtn.disabled = false;
                loginBtn.innerHTML = `<span>Đăng nhập Zalo</span>`;
            }
        }
    } catch (error) {
        console.error('Login error:', error);
        alert('Lỗi kết nối server');
        if (loginBtn) {
            loginBtn.disabled = false;
        }
    }
}

function startQRPolling() {
    if (qrPollingInterval) return;
    checkZaloStatus();
    qrPollingInterval = setInterval(checkZaloStatus, 1500);
}

function stopQRPolling() {
    if (qrPollingInterval) {
        clearInterval(qrPollingInterval);
        qrPollingInterval = null;
    }
}

async function handleZaloLogout() {
    try {
        await fetch('/api/zalo/logout', { method: 'POST' });
        updateZaloUI(false, false, null);
        const messagesList = document.getElementById('messagesList');
        if (messagesList) {
            messagesList.innerHTML = `
                <div class="no-messages">
                    <span>📭</span>
                    <p>Chưa có tin nhắn</p>
                </div>
            `;
        }
        const messageCount = document.getElementById('messageCount');
        if (messageCount) messageCount.textContent = '0';
    } catch (error) {
        console.error('Logout error:', error);
    }
}

// Send gold prices to group
const TARGET_GROUP_ID = '1272065881604984854';

async function sendGoldPricesToGroup() {
    const sendBtn = document.getElementById('sendGoldBtn');
    if (!sendBtn) return;

    const originalText = sendBtn.innerHTML;
    sendBtn.disabled = true;
    sendBtn.innerHTML = `<span>Đang gửi...</span>`;

    try {
        const response = await fetch('/api/zalo/send-gold-prices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ groupId: TARGET_GROUP_ID })
        });

        const result = await response.json();

        if (result.success) {
            sendBtn.innerHTML = `<span>✅ Đã gửi!</span>`;
            setTimeout(() => {
                sendBtn.innerHTML = originalText;
                sendBtn.disabled = false;
            }, 2000);
        } else {
            alert('Lỗi: ' + (result.error || 'Không thể gửi tin nhắn'));
            sendBtn.innerHTML = originalText;
            sendBtn.disabled = false;
        }
    } catch (error) {
        console.error('Send error:', error);
        alert('Lỗi kết nối: ' + error.message);
        sendBtn.innerHTML = originalText;
        sendBtn.disabled = false;
    }
}

function startMessagePolling() {
    if (messagePollingInterval) return;
    fetchMessages();
    messagePollingInterval = setInterval(fetchMessages, 3000);
}

function stopMessagePolling() {
    if (messagePollingInterval) {
        clearInterval(messagePollingInterval);
        messagePollingInterval = null;
    }
}

async function fetchMessages() {
    try {
        const response = await fetch('/api/zalo/messages');
        const result = await response.json();

        if (result.success && result.messages) {
            renderMessages(result.messages);
        }
    } catch (error) {
        console.error('Error fetching messages:', error);
    }
}

function renderMessages(messages) {
    const messagesList = document.getElementById('messagesList');
    const messageCount = document.getElementById('messageCount');

    if (!messagesList) return;

    if (messageCount) messageCount.textContent = messages.length.toString();

    if (messages.length === 0) {
        messagesList.innerHTML = `
            <div class="no-messages">
                <span>📭</span>
                <p>Chưa có tin nhắn</p>
            </div>
        `;
        return;
    }

    let html = '';
    messages.forEach(msg => {
        html += `
            <div class="message-item">
                <div class="message-header">
                    <span class="message-sender">${msg.senderName}${msg.isGroup ? '<span class="message-badge group">Group</span>' : ''}</span>
                    <span class="message-time">${msg.timestamp}</span>
                </div>
                <div class="message-content">${msg.content}</div>
            </div>
        `;
    });

    messagesList.innerHTML = html;
}

async function sendSilverPricesToGroup() {
    const sendBtn = document.getElementById('sendSilverBtn');
    if (!sendBtn) return;

    const originalText = sendBtn.innerHTML;
    sendBtn.disabled = true;
    sendBtn.innerHTML = `<span>Đang gửi...</span>`;

    try {
        const response = await fetch('/api/zalo/send-silver-prices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ groupId: TARGET_GROUP_ID })
        });

        const result = await response.json();
        if (result.success) {
            alert('✅ Đã gửi giá BẠC thành công!');
        } else {
            alert('❌ Lỗi: ' + result.error);
        }
    } catch (error) {
        console.error('Error sending silver prices:', error);
        alert('Lỗi: ' + (error.message || 'Không thể gửi tin nhắn'));
    } finally {
        sendBtn.disabled = false;
        sendBtn.innerHTML = originalText;
    }
}

// ===== INIT =====

document.addEventListener('DOMContentLoaded', () => {
    initSourceTabs();
    fetchAllGoldPrices();
    checkZaloStatus();

    // Auto-refresh every 5 minutes
    setInterval(fetchAllGoldPrices, 5 * 60 * 1000);
});

const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');
const fs = require('fs');
const { Zalo, ThreadType } = require('zca-js');

const app = express();
const PORT = 3000;
const VERSION = '1.5.0';

// Store Zalo instance and messages
let zaloApi = null;
let isLoggedIn = false;
let isLoggingIn = false;
let incomingMessages = [];
const MAX_MESSAGES = 50;
const QR_PATH = path.join(__dirname, 'public', 'qr.png');

// Gold price sources
const GOLD_SOURCES = {
    sjc: { name: 'SJC', url: 'https://giavang.org/trong-nuoc/sjc/' },
    doji: { name: 'DOJI', url: 'https://giavang.org/trong-nuoc/doji/' },
    pnj: { name: 'PNJ', url: 'https://giavang.org/trong-nuoc/pnj/' },
    'bao-tin-minh-chau': { name: 'Bảo Tín Minh Châu', url: 'https://giavang.org/trong-nuoc/bao-tin-minh-chau/' },
    'bao-tin-manh-hai': { name: 'Bảo Tín Mạnh Hải', url: 'https://giavang.org/trong-nuoc/bao-tin-manh-hai/' },
    'phu-quy': { name: 'Phú Quý', url: 'https://giavang.org/trong-nuoc/phu-quy/' },
    'mi-hong': { name: 'Mi Hồng', url: 'https://giavang.org/trong-nuoc/mi-hong/' },
    'ngoc-tham': { name: 'Ngọc Thẩm', url: 'https://giavang.org/trong-nuoc/ngoc-tham/' }
};

// Middleware
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ===== GOLD PRICE ENDPOINTS =====

// Helper function to scrape gold prices from giavang.org
async function scrapeGoldPrices(url) {
    const response = await axios.get(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        timeout: 10000
    });

    const $ = cheerio.load(response.data);
    const prices = [];

    // 1. Try .gold-price-box (Main prices for SJC/others)
    if ($('.gold-price-box').length > 0) {
        const boxText = $('.gold-price-box').text().replace(/\s+/g, ' ').trim();

        // Regex to match "Mua vào <number>" and "Bán ra <number>"
        // Usually: Miếng (Buy, Sell), then Nhẫn (Buy, Sell)
        const priceRegex = /(?:Mua vào|Bán ra)\s*([\d,.]+)/gi;
        const matches = [...boxText.matchAll(priceRegex)];

        if (matches.length >= 4) {
            const v1 = matches[0][1]; // Miếng Buy
            const v2 = matches[1][1]; // Miếng Sell
            const v3 = matches[2][1]; // Nhẫn Buy
            const v4 = matches[3][1]; // Nhẫn Sell

            prices.push({
                type: 'Vàng Miếng SJC',
                buy: v1,
                sell: v2
            });
            prices.push({
                type: 'Vàng Nhẫn SJC',
                buy: v3,
                sell: v4
            });
        }
    }

    // 2. Try table format (Detailed list)
    $('table tbody tr').each((index, element) => {
        const columns = $(element).find('td');
        if (columns.length >= 3) {
            const type = $(columns[0]).text().trim();
            const buy = $(columns[1]).text().trim();
            const sell = $(columns[2]).text().trim();
            if (type && buy && sell) {
                // Avoid duplicates if we already added main prices
                const isMainLike = (type.includes('Miếng') || type.includes('Nhẫn')) && type.includes('SJC');
                if (!isMainLike || prices.length === 0) {
                    prices.push({ type, buy, sell });
                }
            }
        }
    });

    // 3. Fallback: parse text format (for Mi Hồng, etc.)
    if (prices.length === 0) {
        const bodyText = $('body').text();
        // Pattern: "Giá Vàng TYPE đang là X triệu... mua vào và Y triệu... bán ra"
        const lines = bodyText.split('\n');
        for (const line of lines) {
            const match = line.match(/Giá Vàng\s+(.+?)\s+đang là\s+([\d,.]+)\s*triệu.*?mua vào(?:\s*và\s*([\d,.]+)\s*triệu.*?bán ra)?/);
            if (match) {
                const type = match[1].trim();
                const buy = match[2] ? match[2].replace(',', '.') : '';
                const sell = match[3] ? match[3].replace(',', '.') : '';
                if (type && buy) {
                    prices.push({ type, buy: buy + ' tr', sell: sell ? sell + ' tr' : 'N/A' });
                }
            }
        }
    }

    let updateTime = '';
    const headerText = $('h1').text();
    const timeMatch = headerText.match(/\d{2}:\d{2}:\d{2}\s+\d{2}\/\d{2}\/\d{4}/);
    if (timeMatch) updateTime = timeMatch[0];

    return { prices, updateTime };
}

// Gold price handler
async function handleGoldPriceRequest(req, res) {
    try {
        const source = req.params.source || 'sjc';
        const sourceInfo = GOLD_SOURCES[source];

        if (!sourceInfo) {
            return res.status(400).json({
                success: false,
                error: `Nguồn không hợp lệ. Các nguồn hỗ trợ: ${Object.keys(GOLD_SOURCES).join(', ')}`
            });
        }

        const { prices, updateTime } = await scrapeGoldPrices(sourceInfo.url);

        res.json({
            success: true,
            version: VERSION,
            source: sourceInfo.name,
            updateTime,
            data: prices
        });
    } catch (error) {
        console.error('Error fetching gold prices:', error.message);
        res.status(500).json({
            success: false,
            version: VERSION,
            error: 'Không thể lấy dữ liệu giá vàng'
        });
    }
}

// Get gold prices - default SJC
app.get('/api/gold-prices', handleGoldPriceRequest);

// Get gold prices from a specific source
app.get('/api/gold-prices/:source', handleGoldPriceRequest);

// Get all gold prices from all sources
app.get('/api/gold-all', async (req, res) => {
    try {
        const results = {};
        const promises = Object.entries(GOLD_SOURCES).map(async ([key, info]) => {
            try {
                const { prices, updateTime } = await scrapeGoldPrices(info.url);
                results[key] = { name: info.name, updateTime, prices };
            } catch (e) {
                results[key] = { name: info.name, error: e.message };
            }
        });

        await Promise.all(promises);

        res.json({
            success: true,
            version: VERSION,
            data: results
        });
    } catch (error) {
        console.error('Error fetching all gold prices:', error.message);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Get world gold price
app.get('/api/gold-price-world', async (req, res) => {
    try {
        const response = await axios.get('https://giavang.org/the-gioi/', {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            timeout: 10000
        });

        const $ = cheerio.load(response.data);
        const pageText = $('body').text();

        // Extract XAU/USD price
        let xauUsd = null;
        let xauVnd = null;
        let xauVndPerLuong = null;
        let changePercent = null;
        let updateTime = '';

        // Extract update time from h1
        const h1Text = $('h1').text();
        const timeMatch = h1Text.match(/\d{2}:\d{2}:\d{2}\s+\d{2}\/\d{2}\/\d{4}/);
        if (timeMatch) updateTime = timeMatch[0];

        // Extract prices from page text
        const usdMatch = pageText.match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*USD/);
        if (usdMatch) xauUsd = usdMatch[1];

        const vndMatch = pageText.match(/1\s*Ounce\s*=\s*([\d.,]+)\s*VNĐ/);
        if (vndMatch) xauVnd = vndMatch[1];

        const vndLuongMatch = pageText.match(/1\s*cây\s*vàng.*?có\s*giá\s*là\s*([\d.,]+)\s*VNĐ/);
        if (vndLuongMatch) xauVndPerLuong = vndLuongMatch[1];

        const changeMatch = pageText.match(/([-+]?\d+\.?\d*)\s*%\s*trong\s*24\s*giờ/);
        if (changeMatch) changePercent = changeMatch[1];

        res.json({
            success: true,
            version: VERSION,
            updateTime,
            data: {
                xauUsd: xauUsd ? xauUsd + ' USD/Ounce' : null,
                xauVnd: xauVnd ? xauVnd + ' VNĐ/Ounce' : null,
                xauVndPerLuong: xauVndPerLuong ? xauVndPerLuong + ' VNĐ/Lượng' : null,
                change24h: changePercent ? changePercent + '%' : null
            }
        });
    } catch (error) {
        console.error('Error fetching world gold price:', error.message);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Get list of available sources
app.get('/api/gold-sources', (req, res) => {
    res.json({
        success: true,
        version: VERSION,
        sources: Object.entries(GOLD_SOURCES).map(([key, info]) => ({
            key,
            name: info.name,
            url: `/api/gold-prices/${key}`
        })),
        worldGold: '/api/gold-price-world'
    });
});

// ===== ZALO ENDPOINTS =====

// Get Zalo status
app.get('/api/zalo/status', (req, res) => {
    // Check if QR file exists
    let hasQR = false;
    if (fs.existsSync(QR_PATH)) {
        hasQR = true;
    }

    res.json({
        isLoggedIn,
        isLoggingIn,
        hasQR,
        qrPath: hasQR ? '/qr.png?' + Date.now() : null,
        version: VERSION
    });
});

// Start Zalo QR login
app.post('/api/zalo/login', async (req, res) => {
    try {
        if (isLoggedIn) {
            return res.json({ success: true, message: 'Đã đăng nhập' });
        }

        if (isLoggingIn) {
            return res.json({ success: true, message: 'Đang chờ quét QR...', isLoggingIn: true });
        }

        isLoggingIn = true;

        // Delete old QR if exists
        if (fs.existsSync(QR_PATH)) {
            fs.unlinkSync(QR_PATH);
        }

        // Create Zalo instance
        const zalo = new Zalo({
            selfListen: false,
            checkUpdate: true,
            logging: true
        });

        console.log('🔄 Đang tạo mã QR đăng nhập Zalo...');

        res.json({
            success: true,
            message: 'Đang tạo mã QR...',
            isLoggingIn: true
        });

        // Login with QR - this will save QR to file
        try {
            zaloApi = await zalo.loginQR({
                qrPath: QR_PATH
            });

            isLoggedIn = true;
            isLoggingIn = false;

            console.log('✅ Đăng nhập Zalo thành công!');

            // Start listening for messages
            startMessageListener();

        } catch (loginError) {
            console.error('❌ Login error:', loginError.message);
            isLoggingIn = false;
            isLoggedIn = false;
        }

    } catch (error) {
        console.error('Error starting Zalo login:', error);
        isLoggingIn = false;
        res.status(500).json({
            success: false,
            error: 'Không thể khởi tạo đăng nhập Zalo: ' + error.message
        });
    }
});

// Logout Zalo
app.post('/api/zalo/logout', (req, res) => {
    if (zaloApi && zaloApi.listener) {
        try {
            zaloApi.listener.stop();
        } catch (e) {
            console.log('Listener already stopped');
        }
    }
    zaloApi = null;
    isLoggedIn = false;
    isLoggingIn = false;
    incomingMessages = [];

    // Delete QR file
    if (fs.existsSync(QR_PATH)) {
        fs.unlinkSync(QR_PATH);
    }

    res.json({ success: true, message: 'Đã đăng xuất' });
});

// Get messages
app.get('/api/zalo/messages', (req, res) => {
    res.json({
        success: true,
        messages: incomingMessages
    });
});

// Helper to format price
const formatPrice = (priceStr) => {
    if (!priceStr || priceStr === 'N/A') return 'N/A';
    const num = parseFloat(priceStr.replace(/[^\d.,]/g, '').replace(',', '.'));
    if (isNaN(num)) return priceStr;
    return Math.round(num * 1000).toLocaleString('vi-VN');
};

// Helper function to generate Gold Message
async function generateGoldMessage() {
    const findMainPrices = (prices) => {
        let mieng = null, nhan = null;
        for (const p of prices) {
            const t = p.type.toLowerCase();
            if (!mieng && (t.includes('sjc') || t.includes('miếng') || t.includes('9999')) && !t.includes('nhẫn')) {
                mieng = p;
            }
            if (!nhan && t.includes('nhẫn')) {
                nhan = p;
            }
        }
        if (!mieng && prices.length > 0) mieng = prices[0];
        if (!nhan && prices.length > 1) nhan = prices[1];
        return { mieng, nhan };
    };

    const now = new Date().toLocaleString('vi-VN');
    let message = `💰 CẬP NHẬT GIÁ VÀNG 💰\n`;
    message += `📅 ${now}\n`;
    message += `━━━━━━━━━━━━━━━━━━━\n\n`;

    try {
        const worldResponse = await axios.get('https://giavang.org/the-gioi/', {
            headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 8000
        });
        const $ = cheerio.load(worldResponse.data);
        const pageText = $('body').text();
        const usdMatch = pageText.match(/(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*USD/);
        if (usdMatch) {
            message += `🌍 THẾ GIỚI: ${usdMatch[1]} USD/oz\n\n`;
        }
    } catch (e) { console.log('World gold error:', e.message); }

    const allSources = ['sjc', 'doji', 'pnj', 'bao-tin-minh-chau', 'phu-quy', 'mi-hong'];

    for (const source of allSources) {
        try {
            const { prices } = await scrapeGoldPrices(GOLD_SOURCES[source].url);
            const { mieng, nhan } = findMainPrices(prices);

            message += `🏆 ${GOLD_SOURCES[source].name.toUpperCase()}\n`;
            if (mieng) {
                message += `  • Miếng: ${formatPrice(mieng.buy)} - ${formatPrice(mieng.sell)}\n`;
            }
            if (nhan) {
                message += `  • Nhẫn: ${formatPrice(nhan.buy)} - ${formatPrice(nhan.sell)}\n`;
            }
            message += `\n`;
        } catch (e) {
            console.log(`Skip ${source}:`, e.message);
        }
    }

    message += `(Đơn vị: x1.000 VNĐ)\n`;
    message += `📊 Nguồn: giavang.org`;
    return message;
}

// Helper function to generate Silver Message
async function generateSilverMessage() {
    const prices = await fetchSilverPrices();
    if (prices.length === 0) return null;

    const now = new Date().toLocaleString('vi-VN');
    let message = `⚪ CẬP NHẬT GIÁ BẠC ⚪\n`;
    message += `📅 ${now}\n`;
    message += `━━━━━━━━━━━━━━━━━━━\n\n`;
    message += `🏛️ BẢO TÍN MINH CHÂU\n\n`;

    const displayPrices = prices.slice(0, 10);
    displayPrices.forEach(p => {
        const format = (v) => v ? parseInt(v).toLocaleString('vi-VN') : 'N/A';
        message += `🔹 ${p.name}\n`;
        message += `   • Mua: ${format(p.buy)}\n`;
        message += `   • Bán: ${format(p.sell)}\n\n`;
    });

    if (prices.length > 10) {
        message += `... và ${prices.length - 10} loại khác (xem trên web)\n\n`;
    }

    message += `📊 Nguồn: btmc.vn`;
    return message;
}

// Send gold prices to group
app.post('/api/zalo/send-gold-prices', async (req, res) => {
    try {
        if (!isLoggedIn || !zaloApi) return res.status(400).json({ success: false, error: 'Chưa đăng nhập Zalo' });
        const { groupId } = req.body;
        if (!groupId) return res.status(400).json({ success: false, error: 'Thiếu groupId' });

        const message = await generateGoldMessage();

        console.log('📤 Đang gửi giá vàng đến group:', groupId);
        const result = await zaloApi.sendMessage(message, groupId, ThreadType.Group);
        console.log('✅ Đã gửi giá vàng thành công');
        res.json({ success: true, message: 'Đã gửi giá vàng thành công!' });
    } catch (error) {
        console.error('❌ Error sending gold prices:', error);
        res.status(500).json({ success: false, error: 'Lỗi gửi tin nhắn: ' + error.message });
    }
});

// Send silver prices to Zalo
app.post('/api/zalo/send-silver-prices', async (req, res) => {
    try {
        if (!isLoggedIn || !zaloApi) return res.status(400).json({ success: false, error: 'Chưa đăng nhập Zalo' });
        const { groupId } = req.body;
        if (!groupId) return res.status(400).json({ success: false, error: 'Thiếu groupId' });

        const message = await generateSilverMessage();
        if (!message) return res.status(400).json({ success: false, error: 'Không lấy được giá bạc' });

        console.log('📤 Đang gửi giá BẠC đến group:', groupId);
        const result = await zaloApi.sendMessage(message, groupId, ThreadType.Group);
        console.log('✅ Đã gửi giá bạc thành công');
        res.json({ success: true, message: 'Đã gửi giá bạc thành công!' });
    } catch (error) {
        console.error('❌ Error sending silver prices:', error);
        res.status(500).json({ success: false, error: 'Lỗi gửi tin nhắn: ' + error.message });
    }
});

// Start message listener
function startMessageListener() {
    if (!zaloApi || !zaloApi.listener) {
        console.log('⚠️ Không có API listener');
        return;
    }

    zaloApi.listener.on('message', async (message) => {
        try {
            const senderId = message.data?.uidFrom || 'unknown'; // This is user ID
            const content = message.data?.content || message.data?.text || '[Không có nội dung]';
            const threadId = message.threadId; // Group ID or User ID if direct
            const isGroup = message.type === 1; // Assuming 1 is group? need verify. ThreadType.Group check usually better if available context.

            console.log(`📨 Tin nhắn [${isGroup ? 'Group' : 'User'}]: ${content} (Thread: ${threadId})`);

            // COMMAND HANDLING
            const cmd = content.trim().toLowerCase();

            if (cmd === '!giavang') {
                console.log('🤖 Phát hiện lệnh !giavang, đang xử lý...');
                const reply = await generateGoldMessage();
                await zaloApi.sendMessage(reply, threadId, isGroup ? ThreadType.Group : ThreadType.User);
                console.log('✅ Đã trả lời lệnh !giavang');
            }

            if (cmd === '!giabac') {
                console.log('🤖 Phát hiện lệnh !giabac, đang xử lý...');
                const reply = await generateSilverMessage();
                if (reply) {
                    await zaloApi.sendMessage(reply, threadId, isGroup ? ThreadType.Group : ThreadType.User);
                    console.log('✅ Đã trả lời lệnh !giabac');
                } else {
                    await zaloApi.sendMessage("⚠️ Không lấy được giá bạc hiện tại.", threadId, isGroup ? ThreadType.Group : ThreadType.User);
                }
            }

            // Save message to history (limit 10)
            const msgData = {
                id: Date.now(),
                type: message.type,
                threadId: message.threadId,
                senderId: senderId,
                senderName: `User ${senderId.slice(-4)}`,
                content: content,
                timestamp: new Date().toLocaleString('vi-VN'),
                isGroup: isGroup
            };

            incomingMessages.unshift(msgData);
            if (incomingMessages.length > 10) incomingMessages = incomingMessages.slice(0, 10);

        } catch (error) {
            console.error('Lỗi xử lý tin nhắn:', error);
        }
    });

    zaloApi.listener.start();
    console.log('🎧 Đang lắng nghe tin nhắn Zalo...');
}

// ==========================================
// SILVER PRICE FEATURES
// ==========================================

// Helper to fetch silver prices from BTMC
async function fetchSilverPrices() {
    try {
        const response = await axios.get('http://api.btmc.vn/api/BTMCAPI/getpricebtmc?key=3kd8ub1llcg9t45hnoh8hmn7t5kc2v');
        const data = response.data;
        const prices = [];

        if (data && data.DataList && data.DataList.Data) {
            const list = data.DataList.Data;

            list.forEach(item => {
                const row = item['@row'];
                // Construct keys dynamically
                const name = item[`@n_${row}`];
                const buy = item[`@pb_${row}`];
                const sell = item[`@ps_${row}`];

                if (name && (name.toUpperCase().includes('BẠC') || name.toUpperCase().includes('SILVER'))) {
                    prices.push({ name, buy, sell });
                }
            });
        }
        return prices;
    } catch (error) {
        console.error('Error fetching silver prices:', error);
        return [];
    }
}

// Get silver prices endpoint
app.get('/api/silver-prices', async (req, res) => {
    const prices = await fetchSilverPrices();
    res.json({
        success: true,
        count: prices.length,
        data: prices
    });
});

// CRON ENDPOINTS
app.get('/api/cron/send-gold', async (req, res) => {
    const { groupId } = req.query;
    if (!groupId || !isLoggedIn || !zaloApi) {
        return res.status(400).json({ success: false, error: 'Invalid parameters or not logged in' });
    }
    try {
        const message = await generateGoldMessage();
        await zaloApi.sendMessage(message, groupId, ThreadType.Group);
        res.json({ success: true, message: 'Sent gold prices via Cron' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/api/cron/send-silver', async (req, res) => {
    const { groupId } = req.query;
    if (!groupId || !isLoggedIn || !zaloApi) {
        return res.status(400).json({ success: false, error: 'Invalid parameters or not logged in' });
    }
    try {
        const message = await generateSilverMessage();
        if (message) {
            await zaloApi.sendMessage(message, groupId, ThreadType.Group);
            res.json({ success: true, message: 'Sent silver prices via Cron' });
        } else {
            res.status(500).json({ success: false, error: "Failed to fetch silver prices" });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', version: VERSION, isLoggedIn, isLoggingIn });
});

app.listen(PORT, () => {
    console.log(`🚀 Server v${VERSION} đang chạy tại http://localhost:${PORT}`);
});

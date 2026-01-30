const axios = require('axios');
const cheerio = require('cheerio');

async function inspect() {
    try {
        const response = await axios.get('https://giavang.org/trong-nuoc/sjc/', {
            headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        const $ = cheerio.load(response.data);

        console.log('Total boxes:', $('.gold-price-box').length);

        $('.gold-price-box').each((i, el) => {
            console.log(`\n--- Box ${i} ---`);
            const title = $(el).find('h2').text().trim();
            console.log('Title:', title);

            // Check for items with classes
            $(el).find('.gold-price-item').each((j, item) => {
                const label = $(item).find('.gold-price-label').text().trim();
                const value = $(item).find('.gold-price-value').text().trim();
                console.log(`  Item ${j}: Label="${label}", Value="${value}"`);
            });

            // Fallback if structure is different
            if ($(el).find('.gold-price-item').length === 0) {
                console.log('  No .gold-price-item found. Raw text:', $(el).text().trim().substring(0, 100));
            }
        });

    } catch (e) {
        console.error(e);
    }
}

inspect();

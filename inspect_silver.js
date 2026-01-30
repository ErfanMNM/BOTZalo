const axios = require('axios');

async function checkSilver() {
    try {
        const response = await axios.get('http://api.btmc.vn/api/BTMCAPI/getpricebtmc?key=3kd8ub1llcg9t45hnoh8hmn7t5kc2v');
        const data = response.data;

        if (data.DataList && data.DataList.Data) {
            const list = data.DataList.Data;

            const processed = list.map(item => {
                const row = item['@row'];
                return {
                    name: item[`@n_${row}`],
                    buy: item[`@pb_${row}`],
                    sell: item[`@ps_${row}`],
                    date: item[`@d_${row}`]
                };
            });

            const silver = processed.filter(i => i.name && (i.name.toUpperCase().includes('BẠC') || i.name.toUpperCase().includes('SILVER')));
            console.log('Silver items:', JSON.stringify(silver, null, 2));

        } else {
            console.log('Unexpected structure:', JSON.stringify(data).substring(0, 500));
        }

    } catch (e) {
        console.error(e.message);
    }
}

checkSilver();

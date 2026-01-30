const zca = require('zca-js');
console.log('Keys:', Object.keys(zca));
if (zca.ThreadType) {
    console.log('ThreadType:', zca.ThreadType);
} else {
    console.log('ThreadType not found');
}

const fs = require('node:fs');
const path = require('node:path');
const dir = path.resolve(__dirname, '../public/vendor');
fs.mkdirSync(dir, {recursive:true});
fs.copyFileSync(require.resolve('qz-tray/qz-tray.js'), path.join(dir, 'qz-tray.js'));

// Per-bot kill switch: BOT_<NAME>=false turns a bot off.
const enabled = name => process.env[`BOT_${name}`] !== 'false';
module.exports = { enabled };

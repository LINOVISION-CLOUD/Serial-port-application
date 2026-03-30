function calculateModbusCRC16(data) {
    let crc = 0xFFFF;
    for (let i = 0; i < data.length; i++) {
        crc ^= data[i];
        for (let j = 0; j < 8; j++) {
            if ((crc & 0x0001) !== 0) {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    return crc;
}

export function appendCRC16ToHexString(hexString) {
    // Convert hex string to byte array
    const bytes = [];
    for (let i = 0; i < hexString.length; i += 2) {
        bytes.push(parseInt(hexString.substr(i, 2), 16));
    }

    // Calculate CRC16 value
    const crc = calculateModbusCRC16(bytes);

    // Split CRC16 value into two bytes
    const crcBytes = [(crc & 0xFF), (crc >> 8)];

    // Convert CRC16 bytes to hex string
    const crcHex = crcBytes.map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();

    // Append CRC16 to original hex string
    return hexString + crcHex;
}

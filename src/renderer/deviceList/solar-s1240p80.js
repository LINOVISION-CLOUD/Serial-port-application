/**
 * 1240P80 BMS (Battery Management System) Device
 * Protocol: Custom format with DDA5 header
 * Read Command: DDA50300FFFD77 (broadcast, no slave address needed)
 */

// Calculate average NTC temperature
// Format: first byte is NTC count, then each NTC is 2 bytes (4 hex chars)
// Temperature formula: (NTC_value - 2731) / 10
function calculateAverageTemperature(hexString) {
  const ntcCount = parseInt(hexString.substring(0, 2), 16);
  if (ntcCount === 0) return 0;

  const temperatureData = hexString.substring(2);
  let totalTemperature = 0;

  for (let i = 0; i < ntcCount; i++) {
    const ntcHex = temperatureData.substring(i * 4, (i + 1) * 4);
    const ntcValue = parseInt(ntcHex, 16);
    const temperature = (ntcValue - 2731) / 10;
    totalTemperature += temperature;
  }

  return totalTemperature / ntcCount;
}

// Parse hex to signed 16-bit current value (mA)
function parseHexToCurrent(hexValue) {
  let value = parseInt(hexValue, 16);
  // Handle signed 16-bit (negative if > 0x7FFF)
  if (value > 0x7fff) {
    value = value - 0x10000;
  }
  return value;
}

export default {
  name: "Solar-S1240P80/Solar-S1240P100POE",
  defaultSlaveAddress: 1,
  defaultBaudRate: 9600,
  defaultDataBits: 8,
  defaultStopBits: 1,
  defaultParity: "none",
  needSlaveAddress: false, // This device uses broadcast command, no slave address needed

  defaultChecks: [
    {
      name: "Total Voltage",
      type: "line",
      valueType: "number",
      check: "zdy",
      value: null,
      company: "V",
      interval: null,
    },
    {
      name: "Current",
      type: "line",
      valueType: "number",
      check: "dl",
      value: null,
      company: "A",
      interval: null,
    },
    {
      name: "Remaining Capacity",
      type: "line",
      valueType: "number",
      check: "syrl",
      value: null,
      company: "Ah",
      interval: null,
    },
    {
      name: "Nominal Capacity",
      type: "line",
      valueType: "number",
      check: "bcrl",
      value: null,
      company: "Ah",
      interval: null,
    },
    {
      name: "Cycle Count",
      type: "line",
      valueType: "number",
      check: "xhcs",
      value: null,
      company: "次",
      interval: null,
    },
    {
      name: "RSOC",
      type: "line",
      valueType: "number",
      check: "rsoc",
      value: null,
      company: "%",
      interval: null,
    },
    {
      name: "NTC Temperature",
      type: "line",
      valueType: "number",
      check: "ntcc",
      value: null,
      company: "℃",
      interval: null,
    },
    {
      name: "NTC Count",
      type: "line",
      valueType: "number",
      check: "ntcn",
      value: null,
      company: "个",
      interval: null,
    },
    {
      name: "Balance Status Low",
      type: "line",
      valueType: "number",
      check: "jhztl",
      value: null,
      company: "",
      interval: null,
    },
    {
      name: "Balance Status High",
      type: "line",
      valueType: "number",
      check: "jhzth",
      value: null,
      company: "",
      interval: null,
    },
    {
      name: "Protection Status",
      type: "line",
      valueType: "number",
      check: "bhzt",
      value: null,
      company: "",
      interval: null,
    },
    {
      name: "FET Control",
      type: "line",
      valueType: "number",
      check: "fetkz",
      value: null,
      company: "",
      interval: null,
    },
  ],

  readFunction: () => {
    // Fixed broadcast command - no slave address needed
    const command = "DDA50300FFFD77";

    return {
      cmd: command,
      timeout: 2000,
      resolveFn: function (result) {
        // Validate response
        // Response format: [addr:2][func:2][validate:2][length:2][data...][crc:4]
        const func = result.substr(2, 2);
        if (func !== "03") {
          console.log("Invalid function code:", func);
          return null;
        }

        const validatedata = result.substr(4, 2);
        if (validatedata !== "00") {
          console.log("Validation failed:", validatedata);
          return null;
        }

        // Parse data fields (starting from position 8)
        const zdy = result.substr(8, 4); // Total voltage (2 bytes)
        const dl = result.substr(12, 4); // Current (2 bytes, signed)
        const syrl = result.substr(16, 4); // Remaining capacity (2 bytes)
        const bcrl = result.substr(20, 4); // Nominal capacity (2 bytes)
        const xhcs = result.substr(24, 4); // Cycle count (2 bytes)
        const scrq = result.substr(28, 4); // Production date (2 bytes)
        const jhztl = result.substr(32, 4); // Balance status low (2 bytes)
        const jhzth = result.substr(36, 4); // Balance status high (2 bytes)
        const bhzt = result.substr(40, 4); // Protection status (2 bytes)
        const rjbb = result.substr(44, 2); // Software version (1 byte)
        const rsoc = result.substr(46, 2); // RSOC % (1 byte)
        const fetkz = result.substr(48, 2); // FET control (1 byte)
        const dccs = result.substr(50, 2); // Discharge count (1 byte)
        const ntcn = result.substr(52, 2); // NTC count (1 byte)

        // NTC temperature: dynamic length based on NTC count
        const ntcCount = parseInt(ntcn, 16);
        const ntcDataLength = ntcCount * 4 + 2; // 4 hex chars per NTC + 2 for count
        const ntcc = calculateAverageTemperature(
          result.substr(52, ntcDataLength),
        );

        // Build checks array
        const checks = [
          {
            check: "zdy",
            value: parseInt(zdy, 16) / 100,
            time: new Date(),
          },
          {
            check: "dl",
            value: parseHexToCurrent(dl) / 100, // Convert mA to A
            time: new Date(),
          },
          {
            check: "syrl",
            value: parseInt(syrl, 16) / 100,
            time: new Date(),
          },
          {
            check: "bcrl",
            value: parseInt(bcrl, 16) / 100,
            time: new Date(),
          },
          {
            check: "xhcs",
            value: parseInt(xhcs, 16),
            time: new Date(),
          },
          {
            check: "scrq",
            value: parseInt(scrq, 16),
            time: new Date(),
          },
          {
            check: "jhztl",
            value: parseInt(jhztl, 16),
            time: new Date(),
          },
          {
            check: "jhzth",
            value: parseInt(jhzth, 16),
            time: new Date(),
          },
          {
            check: "bhzt",
            value: parseInt(bhzt, 16),
            time: new Date(),
          },
          {
            check: "rjbb",
            value: parseInt(rjbb, 16),
            time: new Date(),
          },
          {
            check: "rsoc",
            value: parseInt(rsoc, 16),
            time: new Date(),
          },
          {
            check: "fetkz",
            value: parseInt(fetkz, 16),
            time: new Date(),
          },
          {
            check: "dccs",
            value: parseInt(dccs, 16),
            time: new Date(),
          },
          {
            check: "ntcn",
            value: ntcCount,
            time: new Date(),
          },
          {
            check: "ntcc",
            value: parseFloat(ntcc.toFixed(2)),
            time: new Date(),
          },
        ];

        return {
          type: "read",
          data: {
            checks: checks,
          },
        };
      },
    };
  },

  // No slave address function needed (broadcast device)
  slaveAddressFunction: null,

  // No config function for this device
  configFunction: null,
};

const { AndroidConfig, withAndroidColors, withAndroidColorsNight } = require('expo/config-plugins');

const palette = require('../src/lib/palette.json');

/**
 * Android's counterpart to DynamicColorIOS: every design token becomes a color
 * resource with a light and a night value, so Android resolves light/dark
 * natively. src/lib/theme.ts refers to them by the same names.
 */
const resourceName = (token) => `accounted_${token.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`;

const assign = (xml, index) =>
  Object.entries(palette).reduce(
    (acc, [token, values]) => AndroidConfig.Colors.assignColorValue(acc, { name: resourceName(token), value: values[index] }),
    xml,
  );

module.exports = function withThemeColors(config) {
  config = withAndroidColors(config, (c) => {
    c.modResults = assign(c.modResults, 0);
    return c;
  });
  return withAndroidColorsNight(config, (c) => {
    c.modResults = assign(c.modResults, 1);
    return c;
  });
};

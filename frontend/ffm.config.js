const path = require('path');
const base = require('./craco.config');
module.exports = {
  ...base,
  webpack: {
    ...base.webpack,
    configure: (config, context) => {
      config = base.webpack.configure(config, context);
      config.entry = path.resolve(__dirname, 'src/ffm/index.js');
      for (const plugin of config.plugins) {
        if (plugin.constructor.name === 'HtmlWebpackPlugin') {
          plugin.userOptions.template = path.resolve(__dirname, 'public/ffm.html');
          plugin.options.template = path.resolve(__dirname, 'public/ffm.html');
        }
      }
      return config;
    },
  },
};

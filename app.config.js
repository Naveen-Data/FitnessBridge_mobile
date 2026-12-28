module.exports = ({ config }) => ({
  ...config,
  name: 'FitnessBridge',
  slug: 'fitnessbridge',
  scheme: 'fitnessbridge',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'com.naveendata.fitnessbridge',
    deploymentTarget: '17.0',
    entitlements: process.env.HEALTHKIT_DISABLED === '1' ? {} : {
      'com.apple.developer.healthkit': true,
      'com.apple.developer.healthkit.background-delivery': true,
    },
    infoPlist: {
      UIBackgroundModes: ['bluetooth-central', 'audio', 'location'],
      NSHealthShareUsageDescription: 'Read activity, sleep, heart metrics, weight and workouts to sync with your private FitnessBridge server.',
      NSLocalNetworkUsageDescription: 'Connect to your FitnessBridge server on your local network.',
      NSLocationWhenInUseUsageDescription: 'Record the route of your outdoor workouts.',
      NSLocationAlwaysAndWhenInUseUsageDescription: 'Record your route when a workout is started by Siri with the screen locked.',
      NSCameraUsageDescription: 'Scan barcodes and nutrition labels on food packets.',
      NSMotionUsageDescription: 'Measure elevation gain during outdoor workouts.',
      NSBluetoothAlwaysUsageDescription: 'Connect to your Helio Strap to receive live heart-rate measurements.',
      NSBluetoothPeripheralUsageDescription: 'Connect to your Helio Strap to receive live heart-rate measurements.',
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  plugins: ['@react-native-community/datetimepicker', './plugins/siri'],
})

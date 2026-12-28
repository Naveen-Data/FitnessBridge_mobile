// Siri reads App Shortcut phrases only from the app target, and ios/ is generated.
const fs = require('fs')
const path = require('path')
const { IOSConfig } = require('expo/config-plugins')

module.exports = (config) => IOSConfig.XcodeProjectFile.withBuildSourceFile(config, {
  filePath: 'FitnessShortcuts.swift',
  contents: fs.readFileSync(path.join(__dirname, 'FitnessShortcuts.swift'), 'utf8'),
  overwrite: true,
})

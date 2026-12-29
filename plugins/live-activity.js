// The Lock Screen and Dynamic Island view is its own small program inside the app, and ios/ is generated.
const fs = require('fs')
const path = require('path')
const { withXcodeProject } = require('expo/config-plugins')

const NAME = 'SetActivity'
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>NSExtension</key><dict>
    <key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string>
  </dict>
</dict></plist>
`

module.exports = (config) => {
  config.ios.infoPlist = { ...config.ios.infoPlist, NSSupportsLiveActivities: true }
  return withXcodeProject(config, (mod) => {
    const project = mod.modResults
    const folder = path.join(mod.modRequest.platformProjectRoot, NAME)
    fs.mkdirSync(folder, { recursive: true })
    fs.copyFileSync(path.join(__dirname, 'SetActivity.swift'), path.join(folder, 'SetActivity.swift'))
    fs.copyFileSync(path.join(__dirname, '../modules/fitness-health/ios/SetAttributes.swift'), path.join(folder, 'SetAttributes.swift'))
    fs.writeFileSync(path.join(folder, 'Info.plist'), PLIST)
    if (project.pbxTargetByName(NAME) || project.pbxTargetByName(`"${NAME}"`)) return mod

    // Without these sections the library silently skips making the app depend on the extension.
    project.hash.project.objects.PBXTargetDependency ||= {}
    project.hash.project.objects.PBXContainerItemProxy ||= {}
    const target = project.addTarget(NAME, 'app_extension', NAME, `${config.ios.bundleIdentifier}.set`)
    const files = ['SetActivity.swift', 'SetAttributes.swift']
    const group = project.addPbxGroup([...files, 'Info.plist'], NAME, NAME)
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup)
    project.addBuildPhase(files, 'PBXSourcesBuildPhase', 'Sources', target.uuid)
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)
    const configurations = project.pbxXCBuildConfigurationSection()
    const list = project.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList]
    for (const { value } of list.buildConfigurations) {
      Object.assign(configurations[value].buildSettings, {
        CODE_SIGN_STYLE: 'Automatic',
        CURRENT_PROJECT_VERSION: '1',
        GENERATE_INFOPLIST_FILE: 'YES',
        INFOPLIST_FILE: `${NAME}/Info.plist`,
        INFOPLIST_KEY_CFBundleDisplayName: 'FitnessBridge',
        IPHONEOS_DEPLOYMENT_TARGET: config.ios.deploymentTarget,
        MARKETING_VERSION: config.version,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1,2"',
      })
    }
    return mod
  })
}

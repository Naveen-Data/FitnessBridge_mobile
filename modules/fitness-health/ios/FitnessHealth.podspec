Pod::Spec.new do |s|
  s.name = 'FitnessHealth'
  s.version = '1.0.0'
  s.summary = 'Read-only FitnessBridge HealthKit integration'
  s.description = s.summary
  s.author = 'FitnessBridge'
  s.homepage = 'https://github.com/Naveen-Data/FitnessBridge'
  s.license = 'Proprietary'
  s.platforms = { :ios => '17.0' }
  s.source = { :git => s.homepage + '.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HealthKit'
  s.frameworks = 'HealthKit', 'CoreBluetooth'
  s.source_files = '**/*.swift'
  s.swift_version = '5.9'
end

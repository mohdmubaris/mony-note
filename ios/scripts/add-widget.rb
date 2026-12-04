# Adds the home-screen widget (WidgetKit extension) and Money Note's native plugin files to the
# Xcode project. Runs on the GitHub Mac before building (the project lives on Windows, so it is
# edited here with the `xcodeproj` gem instead of in Xcode). Safe to run more than once.
require 'xcodeproj'

project_path = File.expand_path('../App/App.xcodeproj', __dir__)
project = Xcodeproj::Project.open(project_path)
app = project.targets.find { |t| t.name == 'App' } or abort('App target not found')

if project.targets.any? { |t| t.name == 'MonyWidget' }
  puts 'Widget already added'
  exit 0
end

# 1) native plugin + view controller in the app target
app_group = project.main_group.children.find { |g| g.respond_to?(:path) && g.path == 'App' && g.isa == 'PBXGroup' } or abort('App group not found')
%w[MainViewController.swift MonyWidgetsPlugin.swift AddExpenseIntent.swift].each do |name|
  next if app_group.files.any? { |f| f.path == name }
  ref = app_group.new_reference(name)
  app.source_build_phase.add_file_reference(ref)
end
app_group.new_reference('App.entitlements') unless app_group.files.any? { |f| f.path == 'App.entitlements' }
# privacy manifest (App Store requirement for "required reason" APIs such as UserDefaults)
unless app_group.files.any? { |f| f.path == 'PrivacyInfo.xcprivacy' }
  app.resources_build_phase.add_file_reference(app_group.new_reference('PrivacyInfo.xcprivacy'))
end

# notification tones (iOS plays only sounds inside the app bundle)
tones = app_group.new_group('tones', 'tones')
Dir.glob(File.expand_path('../App/App/tones/*.wav', __dir__)).sort.each do |path|
  app.resources_build_phase.add_file_reference(tones.new_reference(File.basename(path)))
end
app.build_configurations.each { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements' }

# 2) the widget extension
version = app.build_configurations.first.build_settings['MARKETING_VERSION'] || '1.0'
build = app.build_configurations.first.build_settings['CURRENT_PROJECT_VERSION'] || '1'
ext = project.new_target(:app_extension, 'MonyWidget', :ios, '16.0', nil, :swift)
group = project.main_group.new_group('MonyWidget', 'MonyWidget')
ext.add_file_references([group.new_reference('MonyWidget.swift')])
group.new_reference('Info.plist')
group.new_reference('MonyWidget.entitlements')
ext.resources_build_phase.add_file_reference(group.new_reference('PrivacyInfo.xcprivacy'))
ext.add_system_framework('WidgetKit')
ext.add_system_framework('SwiftUI')
ext.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.monynote.app.MonyWidget'
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = 'MonyWidget/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['CODE_SIGN_ENTITLEMENTS'] = 'MonyWidget/MonyWidget.entitlements'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  s['SKIP_INSTALL'] = 'YES'
  s['MARKETING_VERSION'] = version
  s['CURRENT_PROJECT_VERSION'] = build
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
end

# 3) build it with the app and put it inside App.app/PlugIns
app.add_dependency(ext)
embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(ext.product_reference, true).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

project.save
puts "Added MonyWidget extension (v#{version} build #{build})"
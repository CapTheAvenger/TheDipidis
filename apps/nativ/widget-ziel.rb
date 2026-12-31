# Haengt das Widget als eigenes Ziel an das von Capacitor erzeugte Projekt (TS-53).  ruby widget-ziel.rb <App.xcodeproj> <Kennung>
require 'xcodeproj'
projekt = Xcodeproj::Project.open(ARGV[0])
app = projekt.targets.find { |t| t.name == 'App' } or abort 'Ziel App fehlt'
ziel = projekt.new_target(:app_extension, 'DipidisWidget', :ios, '16.0', nil, :swift)
gruppe = projekt.main_group.new_group('DipidisWidget', 'DipidisWidget')
ansicht = gruppe.new_file('Widget.swift')
ziel.add_file_references([ansicht, gruppe.new_file('WidgetStart.swift')])
app.add_file_references([ansicht]) # nur fuer das Pruefbild (AppViewController.swift, -widgetbild)
ziel.build_configurations.each do |k|
  k.build_settings.merge!('PRODUCT_BUNDLE_IDENTIFIER' => ARGV[1], 'PRODUCT_NAME' => 'DipidisWidget', 'INFOPLIST_FILE' => 'DipidisWidget/Info.plist', 'GENERATE_INFOPLIST_FILE' => 'NO',
    'SWIFT_VERSION' => '5.0', 'TARGETED_DEVICE_FAMILY' => '1,2', 'SKIP_INSTALL' => 'YES', 'APPLICATION_EXTENSION_API_ONLY' => 'YES', 'CURRENT_PROJECT_VERSION' => '1', 'MARKETING_VERSION' => '1.0',
    'LD_RUNPATH_SEARCH_PATHS' => ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks'])
end
app.add_dependency(ziel)
phase = app.new_copy_files_build_phase('Widget einbetten')
phase.symbol_dst_subfolder_spec = :plug_ins
phase.add_file_reference(ziel.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
projekt.save
puts "Widget-Ziel #{ARGV[1]} angelegt"

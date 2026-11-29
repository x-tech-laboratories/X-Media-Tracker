// The desktop app's AppImage and Flatpak bundle, from X-App's preset.

import { electron_builder_config } from '@x-tech-laboratories/x-app/config/electron_builder'

export default electron_builder_config({
  id: 'x-media-tracker',
  name: 'X-Media-Tracker',
  app_id: 'com.xtechlaboratories.xmediatracker',
  comment: 'Movies, TV shows, books and games to watch, read and play',
  categories: ['AudioVideo', 'Utility']
})

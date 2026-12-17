// The desktop app's AppImage and Flatpak bundle, from X-App's preset.

import { electron_builder_config } from '@x-tech-laboratories/x-app/config/electron_builder'

export default electron_builder_config({
  id: 'x-movies',
  name: 'X-Movies',
  app_id: 'com.xtechlaboratories.xmovies',
  comment: 'Movies and TV shows to watch',
  categories: ['AudioVideo', 'Utility']
})

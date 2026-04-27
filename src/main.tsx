import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { router } from '@/router'
import { autoHydrateOnBoot } from '@/features/persistence/hydrate'
import { autoMorphIfStale } from '@/features/persistence/autoMorph'
import { hydrateMonsterImagesFromDisk } from '@/features/sync/monsterImages'
import '@/styles/index.css'

// Séquence de boot : hydrate depuis disque si vide, puis morph les ressources
// dont le mapping a évolué depuis la dernière sync, enfin hydrate les Blobs
// PNG des monstres depuis ./data/monster-images/ (survie à un clear browser).
void (async () => {
  try {
    await autoHydrateOnBoot()
    await autoMorphIfStale()
    await hydrateMonsterImagesFromDisk()
  } catch (err) {
    console.warn('[boot]', err)
  }
})()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)

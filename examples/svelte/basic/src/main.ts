import { mount } from 'svelte'
import type { GraphEngine } from '@graphspotlight/engine'
import App from './App.svelte'

declare global {
  interface Window {
    graphspotlightExample?: GraphEngine
  }
}

mount(App, { target: document.querySelector('#app')! })

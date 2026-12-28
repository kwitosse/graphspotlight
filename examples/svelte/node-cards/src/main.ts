import { mount } from 'svelte'
import '../../../shared/node-cards.css'
import App from './App.svelte'

mount(App, { target: document.querySelector('#app')! })

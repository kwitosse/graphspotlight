import { mountCytoscape } from './cytoscape-shared'
import { runPage } from './page'

// WebGL is a preview in Cytoscape.js and off by default.
runPage(mountCytoscape(true))

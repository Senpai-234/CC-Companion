import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { TaskDialog } from './dialog/TaskDialog'
import './styles.css'

// One renderer bundle, several windows: the hash picks the view.
const [route, query = ''] = window.location.hash.replace(/^#/, '').split('?')

createRoot(document.getElementById('root')!).render(
  <StrictMode>{route === '/task-dialog' ? <TaskDialog params={new URLSearchParams(query)} /> : <App />}</StrictMode>
)

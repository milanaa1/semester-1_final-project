import './styles.css'
import './components/item-card'
import { mount } from './ui/controller'
import reel from './cinema.jpg'

const mark = document.querySelector('#hero-mark')
if (mark instanceof HTMLImageElement) mark.src = reel
mount()

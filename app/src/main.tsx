import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Pet } from './pet/Pet.tsx'

// 🪽 ?pet=<프로필> 이면 맥 화면에 떠 있는 작은 창(desktop/pet.swift)용 화면만 그린다
const pet = new URLSearchParams(location.search).get('pet')
const petProfile = pet && /^[a-z0-9]+$/.test(pet) ? pet : null
if (petProfile) document.documentElement.classList.add('pet-mode')

createRoot(document.getElementById('root')!).render(<StrictMode>{petProfile ? <Pet profile={petProfile} /> : <App />}</StrictMode>)

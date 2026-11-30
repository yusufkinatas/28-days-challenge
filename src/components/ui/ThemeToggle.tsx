import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'
import { iconButtonClass } from './iconButton'

const labels = {
  system: 'Theme: System',
  light: 'Theme: Light',
  dark: 'Theme: Dark'
}

export function ThemeToggle() {
  const { preference, cyclePreference } = useTheme()
  const Icon =
    preference === 'system' ? Monitor : preference === 'light' ? Sun : Moon

  return (
    <button
      onClick={cyclePreference}
      className={iconButtonClass}
      title={labels[preference]}
      aria-label={labels[preference]}
    >
      <Icon size={18} />
    </button>
  )
}

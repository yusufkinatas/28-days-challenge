import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'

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
      className="flex items-center text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
      title={labels[preference]}
      aria-label={labels[preference]}
    >
      <Icon size={16} />
    </button>
  )
}

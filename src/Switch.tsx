import { playHaptic } from './haptics'

const nativeSwitch = 'switch' in HTMLInputElement.prototype

export function Switch({ label, name, defaultChecked, onChange }: {
  label: string
  name?: string
  defaultChecked?: boolean
  onChange?: (checked: boolean) => void
}) {
  return <label className={nativeSwitch ? 'check native-switch' : 'check'}>
    <input type="checkbox" role="switch" {...{ switch: '' }} name={name} defaultChecked={defaultChecked}
      onChange={event => {
        if (onChange) onChange(event.currentTarget.checked)
        else if (!nativeSwitch) playHaptic('selection')
      }}/>
    {label}
  </label>
}

import { Switch } from "@/components/ui/switch"

export default function OptimalPathToggle({ showOptimalPath, setShowOptimalPath }) {
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="optimal-path"
        checked={showOptimalPath}
        onCheckedChange={setShowOptimalPath}
        className="data-[state=checked]:bg-emerald-600"
      />
      <label htmlFor="optimal-path" className="text-sm text-gray-300 cursor-pointer">
        Highlight Optimal Path
      </label>
    </div>
  )
}


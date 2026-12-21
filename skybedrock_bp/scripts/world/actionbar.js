import { system, world} from "@minecraft/server" ;
import { biome_names } from "../data";
import { Vector } from "../utilities";

const biome_names_cache = {}

function get_direction(target, player) {
	if (target && target.dim == player.dimension.id) {
		const view = player.getViewDirection()
		const origin = player.location
		const norm_view = Vector.normalize({x: view.x, y: 0, z: view.z})
		const norm_distance = Vector.normalize({x: target.x - origin.x, y: 0, z: target.z - origin.z})
		const cos = Vector.dot(norm_view, norm_distance)
		const sin = Vector.dot(Vector.cross(norm_distance, norm_view), {x:0, y:1, z:0})
		const angle = Math.atan2(sin, cos)
		return Math.floor(16 * angle / Math.PI + 16) || 0
	} else return system.currentTick % 32
}

system.runInterval(() => { world.getAllPlayers().forEach(player => {
	if (!player.dimension.isChunkLoaded(player.location)) return	
	const biome_on = player.getDynamicProperty('biome_detector')
	const waypoint = player.waypoint
	let hud_biome = ''
	let hud_waypoint = ''
	if (biome_on) {
		const biome_id = player.dimension.getBiome(player.location)?.id
		let biome_name = biome_id ? biome_names_cache[biome_id] : "§0The Void" 
		if (!biome_name) {
			const shortname = biome_id.split(':')[1]
			biome_names_cache[biome_id] = biome_name = biome_names[shortname]
			?? shortname.split('_').map(word => word[0].toUpperCase() + word.substring(1)).join(' ')
		} 
		hud_biome = `biome:l${biome_name.replaceAll('§', '..').length}:b${biome_name}`
	}
	if (waypoint) {
		const {name} = waypoint
		const direction = get_direction(waypoint, player)
		hud_waypoint = `waypoint:d${direction}:w${name}`
	}
	if (biome_on || waypoint) player.onScreenDisplay.setActionBar(`${hud_biome}${hud_waypoint}`)
})}, 2)
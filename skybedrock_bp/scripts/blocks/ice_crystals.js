import { BlockPermutation, system, world } from "@minecraft/server"
import { dimensions } from "../startup.js"
import { Vector } from "../utilities.js"

const updated_chunks = new Set // Set(chunk_hash)
const chunk_arrays = new Map   // Map(chunk_hash, Array(block_hash))
const chunk_maps = new Map     // Map(chunk_hash, Map(block_hash, index))
const interval_ids = new Map        // Map(chunk_hash, run_ids)

const base64_chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/"
const base64_digits = new Map(Array.from(base64_chars, (char, i) => [char, i]))

// converts an array of block hashes into a base64 string
function encode_chunk_array(chunk_array) {
	const letters = [] // holds triplets of letters that represent a 16 bits number
	for (let i = 0; i < chunk_array.length; i++) {
		// parse the hash into 3 numbers (x: 4 bits, y: 8 bits, z: 4 bits)
		const [x, y, z] = cache_hash(chunk_array[i])
		// combine all 3 numbers into one 16 bits number
		const number = x << 12 | y << 4 | z
		// encode the first 6 bits into the first letter
		letters.push(base64_chars[(number >>> 12) & 63])
		// encode the second 6 bits into the second letter
		letters.push(base64_chars[(number >>> 6) & 63])
		// encode the remaining 4 bits into the third letter
		letters.push(base64_chars[number & 63])
	}; return letters.join('') // combine the letters into one string
}

// converts an encoded base64 string back into an array of block hashes
function decode_chunk_array(string) {
	const chunk_array = [] // holds block offset hashes
	for (let i = 0; i < string.length; i += 3) {
		// decode the first letter into first 6 bits
		const part0 = base64_digits.get(string[i + 0]) << 12
		// decode the second letter into second 6 bits
		const part1 = base64_digits.get(string[i + 1]) << 6
		// decode the third letter into the remaining 4 bits
		const part2 = base64_digits.get(string[i + 2]) << 0
		// combine them all into a 16 bits number
		const number = part0 | part1 | part2
		// first 4 bits are x, second 8 bits are y and last 4 bits are z
		chunk_array.push(`${number >>> 12 & 15}_${number >>> 4 & 255}_${number & 15}`)
	}; return chunk_array // return the array of block hashes
}

// creates a new interval when a chunk has blocks of blue ice
function create_crystals_chunk(chunk_hash, blocks = []) {
	// create the hashes array of this chunk
	chunk_arrays.set(chunk_hash, blocks)
	// map the array into entries
	const entries = blocks.map((value, index) => [value, index])
	// create the map for this chunk
	chunk_maps.set(chunk_hash, new Map(entries))
	// stagger the start of each interval
	system.runTimeout(() => {
		// skip if this chunk was deleted or its interval has already started
		if (!chunk_arrays.has(chunk_hash) || interval_ids.has(chunk_hash)) return
		// start the interval and save its run id
		interval_ids.set(chunk_hash, system.runInterval(() => tick_crystals_chunk(chunk_hash), 32))
	}, Math.random() * 32)
}

// stop the interval when a chunk no longer has any blue ice
function destroy_crystals_chunk(chunk_hash) {
	// remove this chunk's array and map
	chunk_arrays.delete(chunk_hash)
	chunk_maps.delete(chunk_hash)
	// get the run id of the chunk's interval and remove it
	const run_id = interval_ids.get(chunk_hash)
	interval_ids.delete(chunk_hash)
	// stop the interval if there was one
	if (run_id != undefined) system.clearRun(run_id)
	// mark this chunk for update
	updated_chunks.add(chunk_hash)
}

function add_blue_ice(chunk_hash, block_hash) {
	// create a new ice crystals chunk if it doesn't exist
	if (!chunk_arrays.has(chunk_hash)) create_crystals_chunk(chunk_hash)
	// get the chunk array and map
	const chunk_array = chunk_arrays.get(chunk_hash)
	const chunk_map = chunk_maps.get(chunk_hash)
	// skip if this block hash is already saved
	if (chunk_map.has(block_hash)) return chunk_array.length
	// add the block hash to the chunk and the array 
	chunk_array.push(block_hash)
	chunk_map.set(block_hash, chunk_array.length - 1)
	// mark this chunk for updating
	updated_chunks.add(chunk_hash)
	// return the new length
	return chunk_array.length
}

function remove_blue_ice(chunk_hash, index) {
	// get the chunk array and map
	const chunk_array = chunk_arrays.get(chunk_hash)
	const chunk_map = chunk_maps.get(chunk_hash)
	// get the block hash from the array and delete it from the map
	chunk_map.delete(chunk_array[index])
	// remove the last block hash of the array
	const popped = chunk_array.pop()
	// mark this chunk for updating
	updated_chunks.add(chunk_hash)
	// destroy the ice crystals chunk if it no longer has blocks
	if (!chunk_array.length) destroy_crystals_chunk(chunk_hash)
	// do not add the last hash back if it was the one that should be deleted
	if (index == chunk_array.length) return
	// put the last hash in place of the deleted hash
	chunk_array[index] = popped
	// update the index of the last hash in the map
	chunk_map.set(popped, index)
}

// loads the chunk arrays from dynamic properties
export function startup() {
	// get the index dynamic property which holds all the chunk hashes
	const hashed_chunks = world.getDynamicProperty('ice_crystal_chunks')
	// do not do anything if there aren't any
	if (!hashed_chunks) return
	// parse the string into an array of chunk hashes
	const chunk_hashes = hashed_chunks.split(' ')
	// process every chunk hash
	for (const chunk_hash of chunk_hashes) {
		// get the dynamic property associated with this chunk
		const encoded_chunk = world.getDynamicProperty(`ice_crystal_chunk:${chunk_hash}`)
		// mark this chunk hash for deletion if it doesn't exist
		if (!encoded_chunk) { updated_chunks.add(chunk_hash); continue }
		// decode hashes array and create this chunk
		create_crystals_chunk(chunk_hash, decode_chunk_array(encoded_chunk))
	}
}

// update the dynamic properties for ice crystals
export function shutdown() {
	// skip this function if there are no changes
	if (!updated_chunks.size) return
	// join all the chunk hashes into one string or undefined if there aren't any
	const value = chunk_arrays.size ? [...chunk_arrays.keys()].join(' ') : undefined
	// save or remove the dynamic property
	world.setDynamicProperty('ice_crystal_chunks', value)
	// process the chunks that got updated
	for (const chunk_hash of updated_chunks) {
		// get the array of this chunk
		const chunk_array = chunk_arrays.get(chunk_hash)
		// encode the array if it exists or undefined if it doesn't
		const value = chunk_array ? encode_chunk_array(chunk_array) : undefined
		// save or remove the dynamic property of this chunk
		world.setDynamicProperty(`ice_crystal_chunk:${chunk_hash}`, value)
	}
}

// listen for blue ice placement
world.afterEvents.playerPlaceBlock.subscribe(({block, dimension}) => {
	// only target the overworld
	if (dimension.id != 'minecraft:overworld') return
	// only target underground
	if (block.y > 64) return
	// only target ice caves biome
	const biome = dimension.getBiome(block.location)?.id
	if (biome != 'minecraft:ice_caves') return
	// hash the block and the chunk
	const chunk_x = Math.floor(block.x / 16), chunk_z = Math.floor(block.z / 16)
	const offset_x = block.x - 16 * chunk_x, offset_z = block.z - 16 * chunk_z
	const chunk_hash = `${chunk_x}_${chunk_z}`
	const block_hash = `${offset_x}_${block.y + 64}_${offset_z}`
	// add the block hash to its chunk array
	const length = add_blue_ice(chunk_hash, block_hash)
	// check if there are too many blocks of blue ice in this chunk
	if (length > 1024) {
		// select a random block hash and remove it
		const selection = Math.random() * length | 0
		remove_blue_ice(chunk_hash, selection)
	}
}, { blockTypes: ['minecraft:blue_ice'] })

// calculate the chance of a placement attempt for this number of blocks and cache it
const MinChance = 0.05, MaxChance = 0.95, MinSize = 1, MaxSize = 256
const K = (1 - MinChance) / MinChance
const P = Math.log(K * MaxChance / (1 - MaxChance)) / Math.log(MaxSize)
const chance_lookup_table = new Map
function calculate_chance(n) {
	if (n < MinSize) return 0
	if (n > MaxSize) return MaxChance
	if (!chance_lookup_table.has(n)) chance_lookup_table.set(n, n**P / (n**P + K))
	return chance_lookup_table.get(n)
}

// parse a hash and cache it
const hashes_cache = Object.create(null)
function cache_hash(hash) {
	const cached = hashes_cache[hash]
	if (cached) return cached
	return hashes_cache[hash] = hash.split('_').map(Number)
}

// parse an offset and cache it
const offsets_cache = Object.create(null)
function cache_offset(hash) {
	const cached = offsets_cache[hash]
	if (cached) return cached
	const [x, y, z] = cache_hash(hash)
	return offsets_cache[hash] = { x, y, z }
}

const crystal_offsets = [
	{ x: 0, y: 1, z: 0 },
	{ x: 0, y: -1, z: 0 },
	{ x: 1, y: 0, z: 0 },
	{ x: -1, y: 0, z: 0 },
	{ x: 0, y: 0, z: 1 },
	{ x: 0, y: 0, z: -1 },
]

const crystal_states = [
	{ "minecraft:block_face": "up" },
	{ "minecraft:block_face": "down" },
	{ "minecraft:block_face": "east" },
	{ "minecraft:block_face": "west" },
	{ "minecraft:block_face": "south" },
	{ "minecraft:block_face": "north" },
]

// this runs every 32 ticks for every chunk with blue ice in it
function tick_crystals_chunk(chunk_hash) {
	// get the array of this chunk
	const chunk_array = chunk_arrays.get(chunk_hash)
	// if the array is missing or empty, destroy this chunk
	if (!chunk_array || !chunk_array.length) { destroy_crystals_chunk(chunk_hash); return }
	// parse the chunk and check if it's loaded
	const [chunk_x, chunk_z] = cache_hash(chunk_hash)
	const chunk_base = { x: chunk_x * 16, y: -64, z: chunk_z * 16 }
	const overworld = dimensions.get('overworld')
	if (!overworld.isChunkLoaded(chunk_base)) return
	// find a random block of blue ice and remove every block that isn't
	let block; while (true) {
		// select a random block hash
		const selection = Math.random() * chunk_array.length | 0
		const block_hash = chunk_array[selection]
		// parse the block hash back into an offset
		const offset = cache_offset(block_hash)
		block = overworld.getBlock(Vector.add(chunk_base, offset))
		// exit the loop if the block is blue ice
		if (block.typeId == 'minecraft:blue_ice') break
		// otherwise remove this block and try again
		else remove_blue_ice(chunk_hash, selection)
		// exit the function if all the blocks got removed
		if (chunk_array.length == 0) return
	}
	// calculate the chance for the attempt to succeed
	if (Math.random() > calculate_chance(chunk_array.length)) return
	// find a face to place a crystal on
	const faces = [0, 1, 2, 3, 4, 5]
	let crystal_block, state; while (faces.length) {
		// select a random face
		const index = Math.random() * faces.length | 0
		const face = faces[index]
		// remove this face from faces
		const popped = faces.pop()
		if (index != faces.length) faces[index] = popped
		// get the block at this face
		const block_face = block.offset(crystal_offsets[face])
		// try another face if it was unloaded
		if (!block_face || !overworld.isChunkLoaded(block_face.location)) continue
		// fail the attempt if there was an ice crystal
		if (block_face.typeId == 'minecraft:ice_crystal') return
		// keep going to make sure there are no ice crystals on the other faces
		if (crystal_block) continue
		// try another face if the light level is too high
		if (overworld.getLightLevel(block_face.location) >= 5) continue
		// try another face if this face was obstructed
		if (!block_face.isAir && block_face.typeId != 'minecraft:water') continue
		// mark this block for placing a crystal and select the correct orientation
		crystal_block = block_face; state = crystal_states[face]
	}
	// place an ice crystal in this block
	if (crystal_block) crystal_block.setPermutation(BlockPermutation.resolve('minecraft:ice_crystal', state))
}
// AR-37a / R18 / GAP-A05: admin-only strings, imported only by src/lib/admin/** and src/routes/admin/**.
// Admin screen PRs add their keys under admin.<screen>. Shared fail.* / box.* / notice.* stay in en.ts.
import type { RoomControl } from '$lib/contract';

export const t = {
	admin: {
		// screens/admin/00-shell.md ADM-SH-21, ADM-SH-22
		conn: {
			title: 'Reconnecting…',
			line: "Can't reach the box. Changes are off until it's back. Ready songs keep playing in the room.",
			back: 'Connected',
			disabled: 'Reconnecting… Changes are off until the box is back.'
		},
		// `selected`: no clipboard (plain http), so the text is selected for a copy by hand.
		copy: { label: 'Copy', done: 'Copied', selected: 'Selected' },
		// screens/admin/00-shell.md §2 and §5: the two shells, the pill, the box drawer and the More hub (ENC-ADMA-003).
		shell: {
			brand: 'Encore',
			serverAdmin: 'Server admin',
			admin: 'Admin',
			signedInUntil: (date: string) => `Signed in until ${date}`,
			backToParty: 'Back to the party',
			party: 'Party',
			navLabel: 'Admin areas',
			tabsLabel: 'Admin',
			docTitle: (screen: string) => `${screen} · Server admin · Encore`,
			groups: { box: 'Box', songs: 'Songs', server: 'Server', people: 'People', access: 'Access', later: 'Later' },
			rows: {
				home: 'Admin home',
				workers: 'Workers',
				profile: 'Model profile',
				library: 'Library',
				metrics: 'Processing metrics',
				bannedSongs: 'Banned songs',
				storage: 'Storage',
				network: 'Network and joining',
				sources: 'Sources',
				rules: 'Song-making rules',
				tvExtras: 'TV extras',
				accounts: 'Accounts',
				access: 'Admin access',
				rooms: 'Rooms',
				about: 'About'
			},
			tabs: { status: 'Status', box: 'Box', songs: 'Songs', more: 'More' },
			badge: {
				cantMake: "Can't make songs",
				toCheck: (n: number) => `${n} to check`,
				reports: (n: number) => `${n} reports`,
				low: 'Low',
				http: 'http',
				turnedOff: 'Turned off'
			},
			dot: {
				cantMake: ", new songs can't be made",
				toCheck: (n: number) => `, ${n} to check`,
				reports: ', lyrics reports',
				needsYou: ', needs you'
			}
		},
		// §5.2
		pulse: {
			noWorker: 'No worker connected',
			blocked: "New songs can't be made",
			making: (n: number) => (n === 1 ? '1 song being made' : `${n} songs being made`),
			nothing: 'Nothing being made',
			offline: (n: number) => (n === 1 ? ' · 1 worker offline' : ` · ${n} workers offline`),
			missing: (n: number) => ` · ${n} model missing`,
			storageLow: ' · storage low',
			line2: (waiting: number, failed: number, up: number, all: number) =>
				`${waiting} waiting · ${failed} failed today · ${up} of ${all} workers up`,
			cantMake: "Can't make songs · ",
			toCheck: (n: number) => `${n} to check`,
			allGood: 'All good',
			label: (line1: string, line2: string) => `The box right now: ${line1}. ${line2}. Open details`
		},
		// §5.4: one job's line in A-06, the drawer, A-23 and A-24.
		queue: {
			finishing: (worker: string, pct: number) => `${worker} · ${pct}% · finishes, then stops`,
			running: (worker: string, pct: number) => `${worker} · ${pct}%`,
			onHold: (job: string) => `On hold: no worker ${job}`,
			jobs: { fetch: 'downloads songs', stems: 'splits the voice', align: 'times the lyrics' },
			chip: { finishing: 'Finishing', running: 'Running', onHold: 'On hold', waiting: 'Waiting' },
			forName: (name: string) => `For ${name}`,
			nobody: 'Picked by nobody yet'
		},
		// §5.3
		drawer: {
			title: 'The box right now',
			workers: (up: number, all: number) => `Workers · ${up} of ${all} up`,
			blockedLine: (jobs: string) => `No online worker ${jobs}.`,
			or: ' or ',
			making: (r: number, w: number) => `Being made · ${r} running, ${w} waiting`,
			nothingMade: 'Nothing is being made',
			failed: (n: number) => `Failed today · ${n}`,
			allFailures: 'All failures',
			nothingFailed: 'Nothing failed today',
			key: 'Admin key',
			access: 'Admin access',
			accessLine: 'Sign out, sign out everywhere, a new key',
			device: { gpu: 'GPU', cpu: 'CPU' },
			pct: (n: number) => `${n}%`,
			status: { offline: 'Offline', problem: 'Model missing' }
		},
		// §5.5
		more: {
			title: 'Settings',
			sub: "Everything about the box that isn't a worker or a song.",
			groups: { making: 'Making songs', box: 'The box', people: 'People', access: 'Access' },
			profile: 'Default models every worker uses',
			rules: 'Limits, better copies, bulk re-make',
			sources: 'YouTube and lyrics providers',
			storage: (gb: string) => `${gb} GB left for songs`,
			network: 'The join address and https',
			tvExtras: 'Heavier TV effects, off by default',
			about: 'About this box',
			aboutLine: 'Version and env-only settings',
			accounts: 'Saved accounts',
			rooms: (host: string) => `${host} is host · release a stuck host`,
			noHost: 'No host tonight yet',
			access: 'The admin link, sign out, a new key',
			key: "Where's my admin key?",
			keyLine: 'The log line, a fixed key'
		},
		// A-06 §8 Admin home. The summary is A-07's (`workers.summary`), the same sentence.
		home: {
			title: 'Admin home',
			glance: {
				title: 'At a glance',
				workers: 'Workers',
				online: (up: number, all: number) => `${up} of ${all} online`,
				cantMake: " · can't make songs",
				modelMissing: ' · 1 model missing',
				making: 'Being made',
				running: (r: number, w: number) => `${r} running · ${w} waiting`,
				onHold: (r: number, w: number) => `${r} running · ${w} on hold`,
				failed: 'Failed today',
				failedN: (n: number) => `${n} attempts failed or retried`,
				none: 'Nothing failed',
				key: 'Admin key and link',
				keyLine: 'Copy the link, sign out, a new key'
			},
			needs: {
				title: 'Needs you',
				noWorker: {
					title: 'No worker connected',
					line: (maker: string, phone: string) => `${maker} Ready songs still play. Guests see "${phone}"`,
					fix: 'How to start a worker'
				},
				blocked: {
					title: (job: string) => `No worker ${job}`,
					line: (phone: string) =>
						`New songs can't be made: they wait in the queue. Ready songs still play. Guests see "${phone}"`,
					fix: 'Open Workers'
				},
				offline: {
					title: (w: string) => `${w} is offline`,
					line: (ago: string) => `Last seen ${ago}. Its settings are kept for when it comes back.`,
					fix: (w: string) => `Open ${w}`
				},
				offlineMany: {
					title: (n: number) => `${n} workers are offline`,
					line: (names: string, k: number) =>
						k ? `${names} and ${k} more. Their settings are kept.` : `${names}. Their settings are kept.`,
					fix: 'Open Workers'
				},
				missing: {
					title: (w: string) => `${w} can't run its stem model`,
					line: (m: string) => `${m} is not on this worker, so it takes no stem jobs until you pick one it has.`,
					fix: 'Pick a model'
				},
				storage: {
					title: 'Storage is nearly full',
					line: (free: string, stop: number) =>
						`Only ${free} GB left under the cap. New songs stop being saved at ${stop} GB. Ready songs still play.`,
					fix: 'Clear space'
				},
				http: {
					title: 'Phones join over plain http',
					line: 'Joining works. Copy link, keeping the screen awake and key change on the TV need https.',
					fix: 'How to fix'
				},
				tvExtraOff: { fix: 'Open TV extras' },
				failed: {
					title: (song: string) => `${song} couldn't be made`,
					tail: ' Nothing else happens to it until you re-make it.',
					noSinger: (song: string, job: string, w: string, reason: string) =>
						`${song} failed at ${job} on ${w} (${reason}). Nobody was waiting for it; phones show it as Can't make tonight.`,
					fix: 'Open its log',
					// admin.js:158
					reason: {
						'out-of-memory': 'out of memory',
						hung: 'stopped as hung',
						'worker-lost': 'the worker dropped off',
						'rate-limited': 'YouTube said too many requests',
						removed: 'the video was removed',
						silent: 'no voice found'
					} as Record<string, string>,
					job: { fetch: 'download', stems: 'split the voice', align: 'time the lyrics' } as Record<string, string>
				},
				ask: {
					title: (name: string, check: string) => `${name} asked about ${check}`,
					line: (ago: string) =>
						`${ago}, from Room settings › Ready for tonight. Their phone shows "Not ready · Asked" until it's fixed.`,
					fix: 'Open Workers',
					seen: 'Mark as seen'
				},
				reports: {
					title: (n: number) => `${n} lyrics problems reported`,
					line: 'Guests tapped "Report a lyrics problem". Only you can fix the words.',
					fix: 'Open reports'
				},
				allGood: {
					title: 'Everything is ready',
					line: 'Workers are up, models are on every worker, storage has room.'
				},
				someone: 'A guest'
			},
			hide: 'Hide on phones tonight',
			unhide: 'Show on phones again',
			hiddenTag: (name: string, role: string) => `Hidden on phones by ${name} (${role})`,
			hidden: {
				title: 'Hidden on phones',
				row: (room: string, name: string, role: string, time: string) =>
					`Hidden on every phone in ${room} by ${name} (${role}) at ${time}. The TV and Admin still show it.`,
				again: 'Show it again',
				none: 'No box warning is hidden for the room',
				noneLine: 'A guest can hide one on their own phone only. Hiding one for everyone takes the host or an admin.'
			},
			check: { make: 'Making new songs', space: 'Room for new songs', join: 'Phones can join' },
			toast: {
				hidden: (room: string) => `Hidden on phones in ${room} tonight · Admin and the TV still show it`,
				shown: 'Showing on every phone again',
				seen: 'Marked as seen',
				failed: "Couldn't save · Try again"
			},
			making: {
				title: 'Making right now',
				all: 'All metrics',
				none: 'Nothing is being made. Every song in the line is ready.',
				// admin.js:531
				job: {
					fetch: 'Download',
					stems: 'Split the voice',
					align: 'Time the lyrics',
					'stems-upgrade': 'Better stems',
					'stems-remake': 'Re-make sound',
					'align-remake': 'Re-make lyrics'
				},
				line: (job: string, sub: string) => (sub ? `${job} · ${sub}` : job)
			},
			box: {
				title: 'The box',
				made: 'Songs made this week',
				typical: 'Typical time to ready',
				// Where the two numbers would be when /api/admin/metrics failed (§5 Error).
				both: 'Songs made this week, typical time to ready',
				room: 'Room for songs',
				left: (gb: string) => `${gb} GB left`,
				host: "Tonight's host",
				noHost: 'Nobody yet',
				noRoom: 'No room open',
				version: 'Version',
				loadError: "Couldn't load this",
				retry: 'Try again'
			},
			first: {
				title: 'First run',
				sub: 'Encore is running. Four steps, one of them optional, and the box is ready.',
				tag: (done: number) => `${done} of 3 done · 1 optional`,
				state: { todo: 'To do', optional: 'Optional', after: 'After step 1', done: 'Done' },
				s1: {
					title: '1. Connect a worker',
					line: 'A worker makes songs singable. Docker ships one; start it on this machine or another one.',
					fix: 'Open Workers'
				},
				s2: {
					title: '2. Check the models',
					line: 'The defaults are fine to start: Demucs for the voice, word-by-word timing, Whisper base.',
					fix: 'Open Model profile'
				},
				s3: {
					title: '3. Test the worker',
					line: 'Runs a 20-second sample through each step. Nothing goes in the library.',
					fix: 'Test a worker'
				},
				s4: {
					title: '4. Check phones can reach the box',
					line: (origin: string) => `Guests open ${origin} from the QR on the TV.`,
					fix: 'Check the join address'
				},
				testOff: 'Connect a worker first',
				note: "The party side (TV, sound, a test song) is set up by any guest on Room settings › Ready for tonight. It doesn't need the key."
			}
		},
		role: { host: 'host', admin: 'admin' },
		// A-17 §8 Accounts.
		accounts: {
			title: 'Accounts',
			sub: (n: number) =>
				`${n} saved account${n === 1 ? '' : 's'}. People in tonight's room are on Room settings › People.`,
			meta: (phones: number, pw: boolean, nights: number) =>
				`${phones} phone${phones === 1 ? '' : 's'} · ${pw ? 'has a password' : 'no password'} · ${nights} night${nights === 1 ? '' : 's'} kept`,
			lastSeen: (ago: string) => `Last seen ${ago}`,
			label: { admin: 'ADMIN', host: 'HOST' },
			empty: 'No saved accounts yet. Guests save one from You › Account.',
			loadError: "Couldn't load this",
			retry: 'Try again',
			more: 'Show more',
			// The old /admin page's way in until the switch PRs (#2096).
			adminPowerLink: 'Admin power for each login'
		},
		// A-18 §8 `admin.account.power.*`, the switch A-17 carries too (#2096), and its confirm (R4B-01).
		account: {
			power: {
				label: (n: string) => `${n}'s login opens Admin without the key`,
				needsKey: 'Giving admin power needs the admin key. Sign in with the key to change this.',
				title: (n: string) => `Let ${n} open Admin without the key?`,
				body: (n: string) =>
					`${n}'s login gets the whole box, the same as the admin key, from any phone they're logged in on.`,
				// A-18 §6 / A-20 §6: what the login gets, then what it doesn't need.
				grants: [
					'Turn workers and their jobs on or off, and change models',
					'Fix, re-make and delete songs, for every room',
					"Sign people's phones out, reset passwords, merge and delete accounts",
					'Release a stuck host and change the join address'
				],
				hostNote: "Being host doesn't need this. You can turn it off here at any time.",
				signsOut: 'Their other phones are signed out, so only phones they log in on again get it.',
				// Your own login, off (A-18 §6, A-20 §6).
				stopTitle: 'Stop your login opening Admin?',
				stopBody:
					"Phones where you're logged in stop opening Admin. To get back in you'll need the admin key or the link from the server log. This browser stays signed in until you sign out.",
				stopYes: 'Stop it',
				stopped: 'Your login no longer opens Admin',
				yes: (n: string) => `Let ${n} open Admin`,
				cancel: 'Not now',
				on: (n: string) => `${n}'s login opens Admin`,
				off: (n: string) => `${n}'s login no longer opens Admin`,
				failed: "Couldn't change that. Try again.",
				// A-18's own group. §8 names these `title`, `label`, `on`, `off`, which A-17's keys above already hold.
				group: 'Admin power',
				row: 'Opens Admin without the key',
				helpOn: (n: string) => `${n} can change workers, songs, storage and accounts from their phone`,
				helpOff: (n: string) => `Off. ${n} can't open Admin.`,
				hostNow: (n: string) => `${n} is tonight's host. Host and admin are separate: being host gives no admin power.`
			},
			// A-18 Account (§8).
			title: 'Account',
			sub: (phones: number, pw: boolean, ago: string) =>
				`${phones} phone${phones === 1 ? '' : 's'} · ${pw ? 'has a password' : 'no password'} · last seen ${ago}`,
			signIn: {
				title: 'Sign-in',
				phones: (n: string) => `Sign out ${n}'s phones`,
				phonesHelp: (c: number) => `${c} phone${c === 1 ? ' needs' : 's need'} the password, or a new join, next time`,
				reset: 'Reset password',
				resetHelp: (n: string) => `Gives a one-time code to read out to ${n}`
			},
			noPassword: (n: string) => `${n} has no password to reset`,
			// Admin power, and the server's 409 for a person with no login (D-46).
			noLogin: (n: string) => `${n} has no password to log in with`,
			noPhones: 'No phones are signed in',
			toast: {
				phonesOut: (n: string) => `${n}'s phones signed out`,
				merged: (o: string) => `Merged into ${o}`,
				deleted: (n: string) => `${n}'s account deleted`
			},
			failed: {
				phones: "Couldn't sign the phones out · Try again",
				reset: "Couldn't reset the password · Try again",
				power: "Couldn't change admin power · Try again",
				merge: "Couldn't merge · Try again",
				del: "Couldn't delete · Try again",
				undo: "Couldn't undo · Try again"
			},
			phonesConfirm: {
				title: (n: string) => `Sign out ${n}'s phones?`,
				body: (c: number, n: string) =>
					`All ${c} phone${c === 1 ? ' is' : 's are'} signed out. ${n} keeps the account and can log in again.`,
				yes: 'Sign out phones'
			},
			resetConfirm: {
				title: (n: string) => `Reset ${n}'s password?`,
				body: (n: string) => `The old password stops working. You get a one-time code to give ${n}.`,
				yes: 'Reset password'
			},
			code: {
				title: (n: string) => `Code for ${n}`,
				line: (n: string) => `Read this out to ${n}. It works once, for 15 minutes.`,
				done: 'Done'
			},
			tidy: {
				title: 'Tidy up',
				merge: 'Merge with another account',
				mergeHelp: 'When one person made two',
				delete: 'Delete account',
				deleteHelp: 'Their nights and playlists go for good'
			},
			merge: {
				pick: (n: string) => `Merge ${n} with…`,
				nights: (c: number) => `${c} night${c === 1 ? '' : 's'}`,
				title: (n: string, o: string) => `Merge ${n} into ${o}?`,
				body: (n: string, o: string) => `Nights, playlists and phones move to ${o}. ${n}'s account goes.`,
				losesAdmin: (n: string) => `${n}'s admin power goes with it.`,
				yes: 'Merge'
			},
			del: {
				title: (n: string) => `Delete ${n}'s account?`,
				body: 'Their kept nights and playlists go for good, and their phones are signed out.',
				yes: 'Delete account'
			},
			// §11's edge cases.
			lastAdminLogin: 'Admin will need the key from then on.',
			selfDelete: 'This browser stays signed in with the key.',
			changed: 'This account changed. Here it is now.',
			gone: 'That account was deleted.',
			back: 'Back to Accounts',
			busy: 'This account is being merged or deleted. Try again in a few seconds.'
		},
		// A-20 §8.
		access: {
			title: 'Admin access',
			sub: 'The key, and who is signed in with it.',
			browser: {
				title: 'This browser',
				signedIn: 'Signed in on this browser',
				until: (d: string) => `Until ${d} (30 days from the link)`,
				signOut: 'Sign out',
				signOutHelp: "Just this browser. You'll need the key again here.",
				viaLogin: (n: string) => `Signed in with ${n}'s login`,
				viaLoginHelp: 'Your login opens Admin on this phone.',
				stopLogin: 'Stop my login opening Admin here',
				stopLoginHelp: 'Log out on You, or turn off Use my login below.'
			},
			useLogin: {
				label: 'Use my login instead of the key',
				help: (n: string) => `Phones where ${n} is logged in open Admin without the key`
			},
			all: {
				title: 'Every admin phone and laptop',
				open: (n: number) => (n === 1 ? '1 admin session is open' : `${n} admin sessions are open`),
				openHelp: 'Encore keeps when each started and ends, not which phone it is',
				everywhere: 'Sign out everywhere',
				everywhereHelp: 'Every admin session ends, including this one',
				note: 'A new key at restart does not sign anyone out. Use this after a restart to lock out old phones.'
			},
			key: {
				title: 'The key',
				link: 'Admin link',
				linkHelp: 'Open it on the phone or laptop you want to use.',
				show: 'Show',
				hide: 'Hide',
				copy: 'Copy',
				copied: 'Copied',
				fixed: "This box uses a fixed key (ENCORE_ADMIN_TOKEN), so there's no link to show. Use the key you set.",
				newKey: 'Make a new admin key',
				newKeyHelp: 'The old link stops working. Other admin phones are signed out.',
				newKeyFixed: 'Change ENCORE_ADMIN_TOKEN and restart to get a new key.'
			},
			help: { title: 'Help', row: "Where's my admin key?", rowHelp: 'The log line, a fixed key, a new key' },
			everywhere: {
				title: 'Sign out everywhere?',
				body: (n: number, device: string) =>
					`All ${n} admin sessions end, including this ${device}. Anyone who needs Admin again opens the link from the server log.`,
				yes: 'Sign out everywhere',
				done: 'Signed out everywhere. Every admin phone needs the key again.'
			},
			newKeyConfirm: {
				title: 'Make a new admin key?',
				body: "The admin link in the log and on this page change. Anyone with the old link can't sign in with it. Every other admin phone and laptop is signed out; this one stays.",
				yes: 'Make a new key',
				done: 'New admin key made · copy the new link'
			},
			signedOut: 'Signed out on this browser',
			// "· Try again" is the row's button (`accounts.retry`).
			linkFailed: "Couldn't load the link",
			failed: "Couldn't do that. Try again."
		},
		device: { laptop: 'laptop', phone: 'phone' },
		// ADM-SH-13 (AR-29): the toast when a stashed draft comes back after sign-in.
		// S-03 and S-02's titles, inside the admin pane (00-shell §7).
		common: {
			draftRestored: 'Your unsaved changes are back',
			notFound: "That doesn't exist",
			error: 'Something broke',
			// A-23 §8 `admin.common.dur.*` (admin.js:37-44): a duration as the admin reads it.
			dur: {
				s: (s: number) => `${s} s`,
				m: (m: number) => `${m} min`,
				ms: (m: number, s: number) => `${m} min ${s} s`,
				hm: (h: number, m: number) => `${h} h ${m} min`,
				none: '–'
			},
			// admin.js:55 `when`: a time today, else its day.
			when: {
				today: (clock: string) => `Today ${clock}`,
				day: (day: string, clock: string) => `${day}, ${clock}`
			},
			// admin.js:45-51
			ago: {
				now: 'just now',
				min: (n: number) => `${n} min ago`,
				hours: (h: number, m: number) => (m ? `${h} h ${m} min ago` : `${h} h ago`),
				days: (d: number) => (d === 1 ? '1 day ago' : `${d} days ago`)
			}
		},
		// A-23 §8 Processing metrics (#2099); `legend`, `part`, `trend` and `spark.open` are the metrics parts' too.
		metrics: {
			title: 'Processing metrics',
			about: 'How fast songs get made, where the time goes, and what failed.',
			aboutSummary: 'About these numbers',
			filter: {
				title: 'Filter',
				range: 'Date range',
				today: 'Today',
				d7: '7 days',
				d30: '30 days',
				worker: 'Worker',
				allWorkers: 'All workers',
				gpu: '(GPU)',
				cpu: '(CPU)',
				model: 'Model',
				allModels: 'All models',
				type: 'Job type',
				allJobs: 'All jobs',
				csv: 'Download CSV',
				attempts: (n: number) => `${n} attempts`,
				more: (k: number) => (k ? `More filters (${k} on) and CSV` : 'More filters and CSV')
			},
			ov: {
				title: 'Overview',
				today: 'Songs made today',
				week: 'This week',
				inFilter: 'In this filter',
				median: 'Median time to ready',
				p90: (d: string) => `9 in 10 within ${d}`,
				ok: 'Succeeded',
				okOf: (a: number, b: number) => `${a} of ${b} songs`,
				failed: 'Failed',
				failedLine: (g: number, f: number) => `${g} songs not ready, ${f} attempts failed or retried`,
				tooFew: 'Fewer than 10 songs: too few to trust the averages yet.',
				pct: (p: number) => `${p}%`
			},
			time: {
				title: 'Where the time goes',
				typical: 'Typical song',
				note: 'Striped = waiting for a worker, plus time lost to failed tries.',
				inside: 'Inside each step',
				step: 'Step',
				part: 'Part',
				runs: 'Runs',
				avg: 'Average'
			},
			who: {
				title: 'By worker and by model',
				gpuBanner: (x: string) => `The GPU splits stems ${x} times faster than the CPU workers here`,
				gpuLine: (g: string, c: string) => `GPU: ${g}× the song's length. CPU: ${c}×.`,
				perWorker: 'Per worker',
				worker: 'Worker',
				device: 'Device',
				jobs: 'Jobs',
				download: 'Download',
				stems: 'Stems',
				lyrics: 'Lyrics',
				speed: 'Stems speed',
				failures: 'Failures',
				none: 'None',
				failedN: (n: number) => `${n} failed`,
				stemModels: 'Stem models',
				readers: 'Lyrics readers',
				model: 'Model',
				runs: 'Runs',
				avg: 'Average',
				modelSpeed: 'Speed',
				on: 'On',
				xSong: (x: string) => `${x}× song`,
				whisper: (size: string) => `Whisper ${size}`,
				notRecorded: 'Not recorded'
			},
			queue: {
				title: 'Queue right now',
				none: 'Nothing is being made',
				started: (d: string) => `started ${d} ago`,
				waiting: (d: string) => `waiting ${d}`
			},
			fails: {
				title: 'Failures',
				none: 'No failures in this range.',
				/** After the song's title: " · Split the voice · try 2". */
				step: (job: string, n: number) => ` · ${job} · try ${n}`,
				showAll: (n: number) => `Show all ${n}`,
				more: 'Show more',
				remake: 'Re-make',
				queued: 'Queued',
				toast: (title: string) => `Re-make of ${title} queued · runs after the songs people picked`,
				failed: "Couldn't re-make it · Try again",
				neverMade: (title: string) =>
					`${title} was never made, so there is nothing to re-make · Pick it on a phone to make it`,
				retried: 'Retried',
				failedChip: 'Failed'
			},
			legend: { wait: 'Waiting (striped)', fetch: 'Download', stems: 'Stems', lyrics: 'Lyrics' },
			part: { wait: 'Waiting', fetch: 'Download', stems: 'Stems', lyrics: 'Lyrics' },
			trend: {
				title: 'Songs made per day',
				heading: 'Trends',
				made: 'Made',
				notMade: 'Not made (striped)',
				day: (d: string, a: number, b: number) => `${d}: ${a} made, ${b} not`
			},
			spark: {
				title: (n: number) => `Charts · last ${n} days`,
				trend: 'Songs made per day',
				trendNow: (today: number, n: number) => `${today} today · ${n} in this filter`,
				time: 'Time to ready',
				timeNow: (d: string) => `Median ${d}`,
				fails: 'Failed or retried',
				failsNow: (today: number, n: number) => `${today} today · ${n} in this filter`,
				who: 'By worker and model',
				whoNow: (x: string) => `GPU splits stems ${x}× faster than CPU`,
				whoNone: 'Jobs, speed and failures per worker',
				perDay: (v: string) => `Per day: ${v}`,
				medianDay: (v: string) => `Daily median in seconds: ${v}`,
				noneDay: 'none',
				perWorker: 'Jobs per worker',
				open: 'Open the chart'
			},
			noMatch: 'No jobs match these filters. Try a longer date range or All workers.',
			noData: 'No songs have been made yet. Numbers show up after the first song is ready.',
			csvToast: (f: string, n: number) => `Downloaded ${f} · ${n} attempts`,
			csvFailed: "Couldn't download the CSV · Try again",
			loadFailed: "Couldn't load this",
			retry: 'Try again'
		},
		// A-24 §8 Song making log (#2100); its failure sentence is A-06's (`home.needs.failed`, decision 3).
		log: {
			back: 'Processing metrics',
			sub: (artist: string, len: string, n: number) => `${artist} · ${len} long · sung ${n} times`,
			fix: 'Fix this song',
			cant: {
				title: "Couldn't be made",
				tail: 'Nothing else happens until you re-make it.',
				nobodyOut: ' Nobody is taken out of the line.'
			},
			now: (job: string, line: string) => (line ? `Now: ${job} · ${line}` : `Now: ${job}`),
			nowLine: (who: string, stage: string | null) => (stage ? `${who}. Step ${stage}.` : `${who}.`),
			run: {
				title: (n: number, when: string) => `Run ${n} · ${when}`,
				ready: (d: string) => `Ready in ${d}`,
				making: 'Being made',
				notReady: 'Not ready'
			},
			result: { ready: 'Ready', retried: 'Retried', failed: 'Failed' },
			col: {
				step: 'Step',
				worker: 'Worker',
				model: 'Model',
				waited: 'Waited',
				took: 'Took',
				result: 'Result',
				error: 'Error'
			},
			try: (n: number) => ` · try ${n}`,
			workerCell: (w: string, dev: string, threads: number | null) =>
				threads ? `${w} · ${dev}, ${threads} threads` : `${w} · ${dev}`,
			align: (size: string, mode: string, aligner: string) => `Whisper ${size}, ${mode}, ${aligner}`,
			forced: 'word by word',
			lines: 'line by line',
			download: 'YouTube (yt-dlp)',
			// admin-data.js `models.aligner`, without "(default)" (R4B-20); an id not here reads as itself.
			aligners: {
				HUBERT_ASR_LARGE: 'HuBERT large',
				HUBERT_ASR_XLARGE: 'HuBERT extra large',
				WAV2VEC2_ASR_LARGE_960H: 'wav2vec 2 large',
				MMS_FA: 'MMS (many languages)'
			} as Record<string, string>,
			inside: 'Inside each step',
			noLog: 'No timings were recorded for this song. It was made before the job log existed.',
			gone: "That song isn't in the library any more.",
			backTo: 'Back to Processing metrics',
			older: (n: number) => `Show older runs (${n})`
		},
		// 00-shell §6: the shared admin parts (src/lib/admin/parts/).
		parts: {
			needsYou: { ok: 'Ready', warn: 'Check', no: 'Not ready', info: 'New', off: 'Off' },
			errorLine: { more: 'Show the whole error', less: 'Show less' },
			device: { gpu: 'GPU', cpu: 'CPU' },
			// A-11 §3: the phone's Songs tab switcher.
			songsSwitch: { label: 'Songs', library: 'Library', metrics: 'Processing' }
		},
		// A-12 §3 (#2822, the seed): Which lyrics and Timing only; the rest of the screen comes in phase 7.
		songFix: {
			back: 'Library',
			lyrics: 'Which lyrics',
			timing: 'Timing',
			loadError: "This song didn't load.",
			retry: 'Try again',
			rowLink: 'Lyrics',
			open: (title: string) => `Fix the lyrics of ${title}`
		},
		// A-11 (#2893, the seed): the old Ready shelf's Manage; the rest of the screen comes in phase 7.
		library: {
			title: 'Library',
			back: 'Server admin',
			all: 'All songs',
			loadFailed: "The library didn't load.",
			retry: 'Try again',
			empty: 'No ready songs yet.',
			find: 'Find a song or artist',
			noMatch: 'Nothing here matches.',
			of: (n: number, total: number) => `${n} of ${total} songs`,
			diskUsed: 'Disk used',
			kept: (size: string) => `Kept ${size}`,
			over: 'Over',
			look: 'Look for new files',
			lookFailed: "Couldn't look for new files",
			found: (n: number) => (n ? `${n} new ${n === 1 ? 'file' : 'files'}` : 'No new files'),
			same: 'Same song?',
			selectAll: 'Select all',
			selectAllN: (n: number) => `Select all ${n}`,
			clearPicks: 'Clear picks',
			more: (n: number) => `Show ${n} more`,
			pickedLabel: 'Picked songs',
			picked: (n: number) => `${n} picked`,
			sound: 'Sound again',
			lyrics: 'Lyrics again',
			keep: 'Keep',
			keepOff: 'Keep off',
			delete: 'Delete',
			undo: 'Undo',
			bulkFailed: "Couldn't change those songs",
			offline: "Couldn't reach the box",
			remaking: (what: 'sound' | 'lyrics', songs: string) => `Making the ${what} again for ${songs}`,
			queuedRemake: (what: 'sound' | 'lyrics', songs: string, one: boolean) =>
				what === 'sound'
					? `${songs} in tonight's queue: after ${one ? 'its' : 'their'} turn.`
					: `${songs} in tonight's queue: the new lyrics swap in between lines.`,
			noneRemade: 'None of those could be made again',
			deleted: (songs: string) => `${songs} deleted`,
			noneDeleted: 'Nothing was deleted',
			stayed: (songs: string) => `${songs} stayed: kept, or in tonight's queue`
		},
		// A-07 §8: the page, then the parts WorkerRow renders. The empty note's {code} parts are split out.
		workers: {
			title: 'Workers',
			intro: 'Workers make songs singable: download, split the voice, time the lyrics.',
			summary: (n: number, gpu: number, offline: number, made: number, waiting: number) =>
				`${n === 1 ? '1 worker' : `${n} workers`} · ${gpu} GPU · ${offline} offline · ${made} being made${waiting ? `, ${waiting} waiting` : ''}`,
			blocked: {
				title: (jobs: string) => `No online worker ${jobs}`,
				line: "New songs can't be made: they wait in the queue. Ready songs still play. Turn the job back on for a worker below.",
				or: ' or '
			},
			empty: {
				title: 'No workers connected',
				line: 'Songs that are already ready still play. Start a worker on this machine, or on any computer that can reach it:',
				cmd: 'docker compose up -d worker',
				note: (url: string, tail: string) => [
					'Another computer needs ',
					`ENCORE_CORE_URL=${url}`,
					' and the worker token (',
					'ENCORE_WORKER_TOKEN',
					', shown here as ',
					`---- ${tail}`,
					').'
				],
				/** With no worker token set up, a worker needs only the address. */
				noteNoToken: (url: string) => ['Another computer needs ', `ENCORE_CORE_URL=${url}`, '.']
			},
			machine: (host: string, cpus: number | null, memGb: number | null, gpu?: string, vramGb?: number) =>
				[
					host,
					cpus === null ? null : `${cpus} cores`,
					memGb === null ? null : `${memGb} GB`,
					gpu ? `${gpu}${vramGb ? `, ${vramGb} GB` : ''}` : 'no GPU'
				]
					.filter(Boolean)
					.join(' · '),
			status: {
				working: 'Working',
				idle: 'Idle',
				offline: (ago: string) => `Offline · last seen ${ago}`,
				missing: 'Has a problem: model missing',
				problem: (p: string) => `Has a problem: ${p}`
			},
			now: (what: string, title: string, pct: number | null) =>
				`Now: ${what} ${title}${pct === null ? '' : ` · ${pct}%`}`,
			job: { fetch: 'Download', stems: 'Stems', align: 'Lyrics' },
			/** What a working worker's "Now:" line says it's doing (`admin.js` `w.now.what`). */
			doing: { fetch: 'Downloading', stems: 'Splitting the voice', align: 'Timing the lyrics' },
			jobOff: (job: string) => `${job} off`,
			jobWhenBack: (job: string) => `${job} · when back`,
			badge: { missing: "Can't run its model", changed: (n: number) => `${n} changed from default` }
		},
		// A-19 Rooms (screens/admin/INDEX.md, ENC-ADMM-519).
		rooms: {
			title: 'Rooms',
			none: 'No room is open',
			people: 'People',
			host: 'Host',
			noHost: 'No host',
			locks: (list: string[]) => `${list.join(', ')} locked`,
			lockAll: 'Everything locked',
			control: {
				skip: 'Skip',
				playback: 'Playback',
				line: 'Line',
				settings: 'Settings',
				phases: 'Phases',
				crates: 'Crates',
				screens: 'Screens',
				people: 'People',
				night: 'End the night'
			} satisfies Record<RoomControl, string>,
			release: 'Release host',
			confirmTitle: (name: string) => `Release ${name} as host?`,
			confirmBody: (code: string) =>
				`Room controls open to everyone in ${code}. The TV says "Room controls are open again".`,
			released: (name: string) => `${name} is no longer host`,
			failed: "Couldn't release the host. Try again.",
			note: "Admin isn't the host. Take host from your own phone like anyone."
		},
		// A-14 §8: Network and joining.
		network: {
			title: 'Network and joining',
			sub: "The address on the TV's QR, and whether phones can reach it.",
			reach: {
				ok: 'Phones can reach the box',
				okLine: (t: string) => `Checked from this browser at ${t}.`,
				no: "Phones can't reach the box",
				noLine: (a: string) =>
					`This browser couldn't open ${a}. Check the address and that phones are on the same Wi-Fi.`,
				split: "The box reached itself; this browser couldn't."
			},
			check: 'Check again',
			checking: 'Checking…',
			https: {
				ok: 'Secure address (https)',
				okLine: 'Every phone feature works.',
				http: 'Phones join over plain http',
				httpLine:
					"Joining works. Phone browsers turn off Copy link and keeping the screen awake, and the TV's browser can't change key, without https."
			},
			address: {
				title: 'Join address',
				proxy: 'Through your https proxy',
				lan: 'This machine on the Wi-Fi',
				env: 'From ENCORE_PUBLIC_ORIGIN',
				saved: 'Saved · the TV shows the new QR'
			},
			join: {
				title: 'How guests join',
				code: (c: string) => `Room code ${c}`,
				noRoom: 'No room is open yet.',
				making: 'Making a code…'
			},
			newCode: {
				row: 'Make a new room code',
				help: 'Phones already in stay in',
				title: 'Make a new room code?',
				body: 'The TV shows a new QR. Phones already in stay in. Anyone with the old code sees "That code has ended".',
				yes: 'New code',
				done: (c: string) => `New code ${c}`
			},
			hiddenBy: (name: string, role: string) => `Hidden on phones by ${name} (${role})`,
			failed: "Couldn't save · Try again",
			loadFailed: 'Couldn’t load this',
			retry: 'Try again'
		},
		// A-13 §8: Storage.
		storage: {
			title: 'Storage',
			sub: (free: string, songs: number, used: string, cap: number, disk: string) =>
				`${free} GB left for new songs (about ${songs} songs). Songs use ${used} of the ${cap} GB cap; the disk has ${disk} GB free.`,
			subNoCap: (free: string, songs: number, used: string, disk: string) =>
				`${free} GB left for new songs (about ${songs} songs). Songs use ${used} GB; the disk has ${disk} GB free.`,
			diskFirst: 'The disk fills before the cap.',
			low: {
				title: 'Storage is nearly full',
				line: (stop: number) =>
					`New songs stop being saved at ${stop} GB left. Ready songs still play. Clear made files below, or raise the cap.`
			},
			hiddenBy: (name: string, role: string) => `Hidden on phones by ${name} (${role})`,
			using: 'What’s using space',
			meter: (pct: number) => `${pct}% of the cap used`,
			part: {
				audio: { label: 'Original audio', note: 'Back this up. Encore never clears it.' },
				derived: {
					label: 'Made files (stems, mixes)',
					note: 'Can be made again. Songs nobody sang in 90 days can go.'
				},
				meta: { label: 'Lyrics and song facts', note: 'Small. Back this up.' },
				thumbs: { label: 'Thumbnails', note: 'Cache, refills by itself.' }
			},
			tag: { backup: 'Back up', remake: 'Can be made again' },
			clear: {
				group: 'Clear space',
				row: (gb: string) => `Clear ${gb} GB of made files`,
				help: 'Thumbnails, and stems of songs nobody sang in 90 days. They’re made again if someone picks them.',
				confirmTitle: (gb: string) => `Clear ${gb} GB?`,
				confirmBody: (n: number) =>
					`Removes thumbnails and the made files of ${n} songs nobody sang in 90 days. Original audio and lyrics stay. Those songs take about 2 min to make again when picked.`,
				yes: 'Clear space',
				done: (gb: string) => `Cleared ${gb} GB`
			},
			cap: {
				label: 'Cap for songs',
				help: 'Set by ENCORE_MEDIA_MAX_GB, needs a restart',
				value: (gb: number) => `${gb} GB`,
				none: 'No cap'
			},
			nothing: 'Nothing to clear right now',
			partial: (gb: string) => `Cleared ${gb} GB · some files were in use`,
			failed: 'Couldn’t clear space · Try again',
			loadFailed: 'Couldn’t load this',
			retry: 'Try again'
		},
		// A-25 §8: TV extras. `{extra}` is always a key's `label`, never the raw key. The sub says once what an extra is
		// and that the TV may turn one off (less text: §8's intro, the plate's title and the confirm's middle repeat it).
		tvExtras: {
			title: 'TV extras',
			sub: 'Heavier TV effects, off by default. The TV turns one off by itself if the picture starts to stutter.',
			chip: { on: 'On', off: 'Off', autoOff: 'Turned off automatically' },
			// The auto-off plate: the chip says what happened, the plate where and when.
			autoOffWhere: (screen: string, time: string) => `${screen} · ${time}`,
			// A-06's Needs you row (D-48), which has no chip beside it, so it says both.
			autoOff: (extra: string) => `TV turned off ${extra} to stay smooth`,
			autoOffSub: (screen: string, time: string) => `${screen} · ${time}. Turn it back on to try again.`,
			// An extra this build has no name for (an unlisted one), so the raw key never shows.
			someExtra: 'an effect',
			backOn: 'Turn it back on',
			// C-SET-01's words, for Turn it back on (a button, not a row, so it has no row to roll back).
			saveFailed: 'Couldn’t save · Try again',
			without: (fallback: string) => `Without it: ${fallback}`,
			noScreen: 'No screen is connected. These switch on for the next TV that joins.',
			confirm: {
				title: (extra: string) => `Turn on ${extra}?`,
				// `what` is the row's own sentence ("The moving bars…"), read mid-sentence here.
				body: (what: string) =>
					`It adds ${what.charAt(0).toLowerCase()}${what.slice(1)} Everything else on the TV is unchanged.`,
				wasOff: (time: string, screen: string) => `It was turned off at ${time} on ${screen}.`,
				yes: 'Turn it on'
			},
			toast: {
				on: (extra: string) => `${extra} is on · watch the TV for a song`,
				off: (extra: string, fallback: string) => `${extra} is off · the TV shows ${fallback}`
			},
			budget: (layers: number, animations: number, heap: number) =>
				`Costs up to ${layers} more layers, ${animations} animations and ${heap} MB while it's on.`,
			key: {
				beatVisualizer: {
					label: 'Beat visualizer',
					what: 'The moving bars behind the lyrics.',
					fallback: 'one static bar, painted once'
				},
				glowFlicker: {
					label: 'Glow flicker',
					what: 'Neon that breathes on plates, chips and rings.',
					fallback: 'the same glow, held steady at full strength'
				},
				denseCheers: {
					label: 'Dense cheers',
					what: 'A fountain of cheers, up to six names at once.',
					fallback: 'one cheer at a time, the rest added as +N'
				},
				hypeMeter: {
					label: 'Hype meter',
					what: 'A meter beside the cheers, and a flare when the room goes wild.',
					fallback: 'the cheer lane alone'
				},
				phaseCrossfade: {
					label: 'Phase crossfade',
					what: "The night's background fades over 8 seconds when the phase turns.",
					fallback: 'the background cuts, with one short fade over it'
				}
			} as Record<string, { label: string; what: string; fallback: string }>
		},
		// A-15 §8 (#2093): where songs and lyrics come from, as the workers report it.
		sources: {
			title: 'Sources',
			sub: 'Where songs and lyrics come from.',
			audio: {
				title: 'Audio',
				yt: 'YouTube (yt-dlp)',
				ytHelp: "Searches and downloads the song's audio"
			},
			yt: {
				ok: 'YouTube downloads work',
				okLine: (workers: string) => `${workers} checked at start.`,
				refusal: (ago: string) => ` Last refusal ("Too Many Requests") was ${ago}; Encore retried.`,
				fail: 'YouTube check failed',
				failLine: (w: string) => `${w} reported:`,
				failTail: "Downloads may fail until it's fixed. Ready songs still play."
			},
			lyrics: {
				ok: 'Lyrics providers reachable',
				okLine: 'Captions from the video, LRCmux and LRCLIB.',
				down: "Lyrics providers didn't answer",
				downLine: 'Whisper listens to the voice instead, which is slower.'
			},
			env: {
				title: 'Set on each worker',
				annotate: 'Name songs with MusicBrainz',
				offline: 'Offline mode',
				offlineHelp: 'only files already on the box',
				providers: 'Lyrics providers',
				defaults: 'Defaults',
				on: 'On',
				off: 'Off',
				differs: 'Differs',
				note: 'These are env vars read when each worker starts.',
				offlineWorker: '(offline)',
				unknown: '–'
			},
			// §11: up to 3 names, then "and {n} more".
			names: (shown: string[], more: number) =>
				more > 0
					? `${shown.join(', ')} and ${more} more`
					: shown.length > 1
						? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
						: (shown[0] ?? ''),
			checking: 'Checking…',
			noWorker: 'No worker has checked yet',
			loadFailed: 'Couldn’t load this',
			retry: 'Try again'
		},
		// A-10 §8: Test this worker (a sheet over A-08).
		test: {
			title: (w: string) => `Test ${w}`,
			body: 'Runs a 20-second sample built into Encore through each job this worker does. Nothing goes in the library or the line.',
			step: { fetch: 'Download the sample', stems: 'Split the voice', align: 'Time the lyrics' },
			waiting: 'Waiting',
			running: 'Running…',
			pass: (t: string) => `Pass · ${t}`,
			fail: 'Fail',
			start: 'Start the test',
			testing: 'Testing…',
			done: 'Done',
			again: 'Test again',
			changeModel: 'Change the model',
			passed: (w: string) => `Passed. ${w} is ready to make songs.`,
			failedAt: (step: string) => `Failed at "${step}". Try a smaller stem model, or 1 song at once.`,
			nothingOn: 'This worker has every job turned off. Turn one on to test it.',
			cantStart: {
				offline: (w: string) => `Couldn't start the test: ${w} is offline.`,
				busy: (w: string) => `A test is already running on ${w}.`,
				making: (w: string) => `${w} is making a song for the room. Try again when it's done.`
			},
			droppedOff: (w: string) => `${w} went offline during the test.`
		},
		// A-16 §8 (#2094): the limits that keep workers from being swamped and the party from overflowing.
		rules: {
			title: 'Song-making rules',
			sub: 'Limits that keep workers from being swamped.',
			picking: {
				title: 'Picking songs',
				label: 'Songs one singer can have being made at once',
				help: "Ready songs don't count.",
				noLimit: 'No limit'
			},
			rooms: {
				title: 'Rooms',
				label: 'Most phones in one party',
				now: (here: number, cap: number, code: string) => `${here} of ${cap} in ${code} now.`,
				help: 'A guest who scans after that sees "This party is full" on their phone; the TV shows "The party is full".',
				env: 'Set by ENCORE_MAX_PHONES',
				envNoLimit: "Set by the box's settings: no limit"
			},
			better: {
				title: 'Better copies',
				label: 'Re-process at higher quality',
				help: (m: string) =>
					`After a song is ready, make a better copy with ${m} when a worker is free. Never swaps mid-song.`,
				which: 'Which model for better copies'
			},
			bulk: {
				title: 'Re-make old songs',
				row: (n: number, m: string) => `Re-make ${n} songs made with ${m}`,
				rowMany: (n: number) => `Re-make ${n} songs made with older models`,
				rowNone: 'Re-make old songs',
				help: "Uses today's model profile. They run after the songs people pick.",
				confirmTitle: (n: number) => `Re-make ${n} songs?`,
				confirmBody: 'Each song keeps playing as it is until its new copy is ready.',
				yes: (n: number) => `Re-make ${n} songs`,
				done: (n: number) => `${n} re-makes queued`
			},
			bulkNone: "Every song uses today's profile",
			bulkHeld: 'No worker can take them right now; they wait until one can.',
			overCap: 'Full: new phones wait for a spot',
			toast: {
				saved: 'Saved',
				cap: (n: number) => `Saved · rooms take up to ${n} people`,
				noCap: 'Saved · no limit on phones'
			},
			fewer: 'Fewer',
			more: 'More',
			failed: 'Couldn’t save · Try again',
			loadFailed: 'Couldn’t load this',
			retry: 'Try again'
		},
		// A-09 §8: the model profile every worker inherits.
		profile: {
			title: 'Model profile',
			sub: 'What every worker does unless its own page changes it. New jobs use changes; running jobs finish as they were.',
			uses: (k: number, n: number) => `${k} of ${n} workers use this`,
			changed: (c: number) => ` · ${c} changed`,
			noWorkers: 'No workers yet',
			everyWorker: 'Every worker uses this unless it changes it',
			aligner: 'Fits the words to the voice, in English',
			upgrade: {
				label: 'Make a better copy later',
				help: (m: string) => `After the first pass, re-split with ${m} when a worker is free`
			},
			rooms: {
				title: 'Rooms',
				label: 'Highest quality any room may ask for',
				help: 'Was the room’s Quality setting. Better models cost worker time.',
				none: 'No limit',
				ft: 'Up to Demucs fine-tuned',
				fast: 'Up to Demucs (fastest)'
			},
			route: {
				title: 'Which worker gets a job',
				gpu: 'Send stem splitting to GPU workers first',
				gpuHelp: 'Then the better model, then the most free slots',
				cpu: 'Use a CPU worker after',
				cpuHelp: 'So the party never waits on a busy GPU',
				sooner: 'Sooner',
				later: 'Later',
				min: (n: number) => `${n} min`
			},
			banner: {
				title: 'Changed a model?',
				before: 'Songs already made keep the old one. ',
				link: 'Re-make old songs in bulk',
				after: ' on Song-making rules.'
			},
			noneHave: 'No online worker has this model.',
			toast: {
				model: 'Saved · new jobs use it; running jobs finish as they were',
				rooms: 'Saved · rooms can ask for this at most',
				saved: 'Saved'
			}
		},
		// A-08 §8: one worker's page.
		worker: {
			back: 'Workers',
			test: 'Test this worker',
			testOffline: 'Test needs the worker online.',
			rename: 'Rename',
			resetAll: (n: number) => `Reset all ${n} to default`,
			forget: 'Forget this worker',
			offline: {
				title: (time: string, ago: string) => `Offline since ${time} (${ago})`,
				line: 'Its settings below are kept and apply when it reconnects with the same id.'
			},
			notFoundTitle: 'Worker',
			notFound: "That worker isn't connected and isn't in the saved list.",
			backToWorkers: 'Back to Workers',
			machine: {
				title: 'Machine',
				device: 'Device',
				gpuMem: 'GPU memory',
				cpu: 'CPU',
				mem: 'Memory',
				version: 'Worker version',
				none: 'none',
				gpu: (name: string) => `GPU (${name})`,
				cpus: (n: number) => `CPU, ${n} cores`,
				cores: (n: number) => `${n} cores`,
				gb: (n: number) => `${n} GB`
			},
			jobs: {
				title: 'Last 10 jobs',
				none: 'No jobs yet.',
				line: (job: string, model: string | null, when: string) => [job, model, when].filter(Boolean).join(' · '),
				took: (sec: number) =>
					sec < 60 ? `${Math.round(sec)} s` : `${Math.floor(sec / 60)} min ${Math.round(sec % 60)} s`
			},
			result: { ready: 'Ready', failed: 'Failed', retried: 'Retried' },
			toast: {
				takes: (w: string, job: string) => `${w} takes ${job} jobs`,
				noLonger: (w: string, job: string) => `${w} no longer takes ${job} jobs`,
				finishesFirst: ' · its current song finishes first',
				resetAll: (w: string) => `${w} uses the default profile again`,
				renamed: (n: string) => `Renamed to ${n}`,
				forgotten: (w: string) => `${w} forgotten`,
				failed: "Couldn't save · Try again",
				saved: (w: string, m: string) => `Saved · ${w} checked it can load ${m}`,
				savedPlain: 'Saved',
				reset: (v: string) => `Back to the default: ${v}`,
				atOnce: (w: string, what: string) => `Saved · ${w} restarts its ${what} between songs`,
				loadFailed: (w: string, m: string) => `${w} couldn't load ${m}`
			},
			lastOff: {
				title: 'No worker will be able to make new songs',
				body: (w: string, does: string) =>
					`${w} is the last online worker that ${does}. Turn it off and new songs can't be made: they wait in the queue, and guests see "Can't make new songs right now. Ready songs still play."`,
				busy: 'The song it’s working on now finishes first.',
				yes: 'Turn it off'
			},
			forgetConfirm: {
				title: (w: string) => `Forget ${w}?`,
				body: 'It leaves the list and its settings are deleted. If it connects again it shows up as new, with the default profile.',
				yes: 'Forget it'
			},
			renameSheet: {
				title: (w: string) => `Rename ${w}`,
				label: 'Name',
				help: (id: string) => ['The id ', id, ' stays the same.'],
				save: 'Save'
			}
		},
		// A-08 §8: the job cards (A-09 shares them).
		jobs: {
			// A-23 §8 `admin.jobs.name`: each job type's name in the metrics and the song log.
			name: {
				fetch: 'Download',
				stems: 'Split the voice',
				align: 'Time the lyrics',
				'stems-upgrade': 'Better stems',
				'stems-remake': 'Re-make sound',
				'align-remake': 'Re-make lyrics'
			},
			card: { fetch: 'Download', stems: 'Split the voice (stems)', align: 'Time the lyrics' },
			let: {
				fetch: 'Let this worker download songs',
				stems: 'Let this worker split stems',
				align: 'Let this worker time lyrics'
			},
			on: 'On',
			off: 'Off: jobs go to other workers',
			noun: { fetch: 'download', stems: 'stems', align: 'lyrics' },
			source: {
				label: 'Audio source',
				help: 'Where songs come from. Change sources on Sources.',
				value: 'YouTube (yt-dlp)'
			},
			atOnce: { fetch: 'Downloads at once', stems: 'Songs split at once' },
			atOnceHelp: "Today it's set when the worker starts",
			restarts: { fetch: 'downloader', stems: 'worker' },
			quality: {
				label: 'Quality vs speed',
				help: 'Picks the model for you. Moving it replaces a hand-picked one.',
				faster: 'Faster',
				balanced: 'Balanced',
				better: 'Better',
				custom: 'Custom',
				output: (step: string, model: string) => `${step} · ${model}`
			},
			stemModel: { label: 'Stem model', builtin: 'Only the built-in models' },
			device: {
				label: 'Device',
				help: 'Set by ENCORE_DEVICE, needs a worker restart',
				gpu: (name: string) => `GPU (${name})`,
				cpu: (n: number) => `CPU, ${n} cores`
			},
			sync: { label: 'Lyric timing', word: 'Word by word', line: 'Line by line' },
			aligner: { label: 'Timer (aligner) model', helpWorker: "Today it's loaded once when the worker starts" },
			asr: { label: 'Lyrics reader (Whisper)', help: 'Listens to the voice when no lyric text is found' },
			line: { default: 'Default', changed: 'Changed from default', reset: 'Reset' },
			notOnWorker: 'Not on this worker',
			missing:
				'Not on this worker. It takes no stem jobs until you pick a model it has. It never swaps models by itself.',
			slowCpu: 'Slow on CPU',
			asrQuality: 'Lyrics reader quality',
			resetDefault: 'Reset to the default',
			memWarn: (need: number, have: number) => `Needs about ${need} GB; this GPU has ${have} GB`,
			memWarnBody: 'It may run out of memory and fail its songs.',
			useAnyway: 'Use it anyway'
		},
		// A-05 §8. The {code} and {b} parts are split out, so the page sets them in <code> and <b>.
		keyHelp: {
			title: "Where's my admin key?",
			docTitle: "Where's my admin key? · Server admin · Encore",
			sub: [
				'Encore prints one admin link in the server log each time it starts. Open it on the phone or laptop you want to use. The key rides after the ',
				'#',
				', so it never reaches a log or a proxy.'
			],
			s1: {
				title: '1. Read it from the log',
				line: ['On the machine running Encore, in the folder with ', 'compose.yaml', ':'],
				looks: 'It looks like this:',
				cmd: 'docker compose logs core | grep "Admin link"',
				sample: '[core] Admin link: http://192.168.1.20:3000/admin#k=ADMIN-KEY-EXAMPLE'
			},
			s2: {
				title: '2. Logs gone? Restart for a new key',
				cmd: 'docker compose restart core',
				line: [
					'A new key is printed. Admin phones that were already signed in stay signed in. To lock them out, use ',
					'Sign out everywhere',
					' in Admin access, then the new link.'
				]
			},
			fixedNote: 'This box uses a fixed key, so a restart keeps the same one.',
			s3: {
				title: '3. Or set a fixed key',
				line: [
					'Set ',
					'ENCORE_ADMIN_TOKEN',
					" in the core service's environment (at least 24 characters). The log line then shows ",
					'<your ENCORE_ADMIN_TOKEN>',
					' instead of the key. Change it and restart to rotate.'
				],
				cmd: 'ENCORE_ADMIN_TOKEN=<at least 24 characters>'
			},
			backSignedIn: 'Admin access',
			backSignedOut: 'Admin sign-in'
		},
		// A-04 §8
		signIn: {
			title: 'Server admin',
			docTitle: 'Server admin · Encore',
			sub: 'For whoever runs the box: workers, models, the library, storage and accounts. Party settings stay on the phones.',
			keyLabel: 'Admin key',
			keyPlaceholder: 'Paste the key from the server log',
			show: 'Show',
			hide: 'Hide',
			submit: 'Sign in',
			submitting: 'Signing in…',
			help: "Where's my admin key?",
			note: 'Signing in keeps this browser in for 30 days.',
			wrongKey: "That's not the admin key. Check you copied all of it, or open the admin link from the log.",
			unreachable: "Couldn't reach the box · Try again",
			linkTitle: 'Signing you in…',
			linkLine: 'Checking the admin link. The key has been taken out of the address bar.',
			expiredTitle: 'You were signed out',
			expiredLine: 'Your admin session ran out. Paste the key again, or open the admin link from the log.',
			toastSignedIn: (date: string) => `Signed in on this browser until ${date}`,
			guest: {
				title: "This is for the box's admin",
				p1: "It runs the box for every room: song makers, the library, storage, the network and accounts. You don't need it to sing.",
				p2: 'Room settings (turns, the TV look, people) are on your phone, under You.',
				note: (name: string) =>
					`${name} runs this box. Run it yourself? Open the admin link from the server log, or paste the key.`,
				back: 'Back to the party',
				haveKey: 'I have the admin key',
				openSignedIn: 'Open Admin (signed in here)',
				// When no kept person is the admin yet (the same words as the admin snapshot's).
				someone: "The box's admin"
			}
		}
	}
} as const;

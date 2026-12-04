# NmapTasks

A web-based network vulnerability scanner built on **nmap**.

With NmapTasks you create **scan tasks**: targets, ports, nmap options and how often to run. You run them
by hand or on a schedule, then browse the results. Results cover hosts, ports, services and versions,
and vulnerabilities with CVE and CVSS. Everything is stored locally in a SQLite database.

The application and nmap run together in a single Docker container. The only thing you need on the host is Docker.

> ⚠️ Only scan networks and systems you are explicitly authorized to test.

NmapTasks uses the [Nmap Security Scanner](https://nmap.org/) to perform its scans.

![Dashboard](imgs/dashboard.png)

## Contents

- [Requirements](#requirements)
- [Installation](#installation)
- [First login](#first-login)
- [Usage](#usage)
- [Configuration](#configuration)
- [Managing the container](#managing-the-container)
- [Changing the nmap version](#changing-the-nmap-version)
- [Backup and restore](#backup-and-restore)
- [Security](#security)
- [Languages](#languages)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [License](#license)
- [Credits](#credits)

## Requirements

- A **Linux** host. The container uses `network_mode: host`, which only works fully on Linux.
- **Docker Engine** 24+ with the **Compose plugin** (`docker compose version` must work).
  See the [official Docker installation guide](https://docs.docker.com/engine/install/).
- During the first build, Internet access to download the base images, the npm packages and the nmap source
  from nmap.org. See [Offline nmap source](#offline-nmap-source) to skip the nmap download.
- At runtime, Internet access is optional. The `vulners` NSE script needs to reach `vulners.com` to look up
  CVEs. Without it, only the vulnerabilities reported by the `vuln` NSE category are found.

No Node.js and no nmap need to be installed on the host.

## Installation

1. **Get the source code** and enter the project folder:

   ```bash
   cd nmap-tasks
   ```

2. **Create the configuration file** (optional but recommended):

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and at least set `ADMIN_PASSWORD` and `TZ` (e.g. `Europe/Rome`).
   All the settings are listed under [Configuration](#configuration).

   Data is stored in `./data`, next to `docker-compose.yml`. The folder is created on first start
   and its permissions are fixed automatically, so no manual `chown` is needed.

3. **Build the image and start the container**:

   ```bash
   docker compose up -d --build
   ```

   The first build compiles nmap from source and takes a few minutes. Later builds use the Docker cache.

4. **Check the logs**:

   ```bash
   docker compose logs -f
   ```

   If `ADMIN_PASSWORD` was left empty, the logs show the generated password for the `admin` user at first startup.
   The logs also report the detected nmap version and whether raw-socket privileges are available.

5. **Open the GUI** at `http://<host>:8080`. Use the port set in `PORT` if you changed it.

## First login

![Login](imgs/login.png)

Log in with `admin` (or the `ADMIN_USERNAME` you configured) and the password set in `.env` (step 2) or shown in the logs (step 4).
You can change the password later in **Settings**.

The admin user is created only at first startup, when the database is empty. Changing
`ADMIN_PASSWORD` afterwards has no effect: use **Settings** instead.

## Usage

### Scan tasks

![Scan tasks](imgs/tasks.png)

Click **New task** and fill in:

- **Targets**: IP addresses, CIDR networks (e.g. `192.168.1.0/24`), ranges (`10.0.0.1-50`) or host names,
  separated by commas, spaces or new lines. Excluded hosts are optional.
- **Ports** (optional): e.g. `22,80,443,1000-2000,U:53`. If set, they replace the ports of the chosen scan level.
- **Scan options**, in one of two modes:
  - **Simple**: pick a depth level.

    | Level | Name | nmap options |
    |---|---|---|
    | 1 | Quick | `-sS -T4 --top-ports 100` |
    | 2 | Standard | `-sS -sV -T4 --top-ports 1000` |
    | 3 | In-depth | `-sS -sV -sC -O -T4 -p1-65535` |
    | 4 | Vulnerabilities | `-sS -sV -O -T4 -p1-65535 --script "vuln and safe"` |
    | 5 | Full (TCP+UDP) | level 4 + `-sU` on the main UDP ports, `--script "vuln and not dos"` |

  - **Advanced**: choose individual options (scan technique, host discovery, version and OS detection,
    timing, ...) and NSE scripts, one by one or by category, with optional `--script-args`.
    Dangerous categories (`dos`, `exploit`, `brute`, `intrusive`, `malware`) are highlighted.
- **Schedule**: manual, once (date and time), or recurring (hourly, daily, weekly, monthly or a custom cron
  expression), with a preview of the next runs. Schedules use the `TZ` time zone.

While you edit the task, a **command preview** shows the exact nmap command that will run.

From the task list you can run a task immediately (▶), edit it, delete it or turn its schedule on and off.

### Runs and results

![Run results](imgs/run_results.png)

The **Runs** page lists every run with live progress and the current nmap phase. A run detail shows:

- a summary: start time, duration, live hosts and open ports;
- **Vulnerabilities**: severity (from CVSS), CVE with a link to NVD, description, host, port and source script.
  You can filter them by severity, host, port and source, and search by CVE or description.
  Entries with a known public exploit are flagged;
- **Hosts**: OS detection, MAC/vendor, ports, services and versions, and the full NSE script output;
- **Command**: the exact command that was run and the nmap version used.

You can download the original nmap XML output from the run page.

### Dashboard and concurrency

The **Dashboard** shows the number of tasks, running scans and live hosts. It also shows vulnerability
counts from the latest completed run of each task, the most vulnerable hosts and the most recent runs.

By default up to 2 scans run at the same time (`MAX_CONCURRENT_SCANS`), and any extra runs are queued.
A task cannot run twice at the same time.

### Settings

The **Settings** page shows the nmap version in use and whether privileged scans are available.
It is also where you change the password and the interface language. The theme (light/dark) is switched
with the button in the header.

## Configuration

Settings are read from the `.env` file next to `docker-compose.yml`. After changing it, run `docker compose up -d`.

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | Port of the web GUI |
| `HOST` | `0.0.0.0` | Address the GUI listens on (e.g. `127.0.0.1` to expose it only locally) |
| `ADMIN_USERNAME` | `admin` | Admin user created at first startup |
| `ADMIN_PASSWORD` | generated | Password of the admin user at first startup. If empty, one is generated and printed in the logs |
| `JWT_SECRET` | generated | Secret used to sign sessions. If empty, it is generated and saved in `data/` |
| `MAX_CONCURRENT_SCANS` | `2` | Maximum number of scans running at the same time |
| `MIN_CIDR_PREFIX` | `16` | Largest IPv4 network accepted as a target (`16` = up to a /16) |
| `TZ` | — | Time zone for schedules and dates (e.g. `Europe/Rome`) |
| `SECURE_COOKIE` | `false` | Send the session cookie only over HTTPS (set to `true` behind an HTTPS reverse proxy) |

### Docker setup notes

- **Host network** (`network_mode: host`): nmap sees the LAN exactly as the host does, so MAC addresses, ARP
  discovery and OS detection are reliable. Because of this, the GUI port is set with `PORT`, not with a port mapping.
- **Capabilities** (`cap_add: [NET_RAW, NET_ADMIN]`): needed for SYN and UDP scans and for OS detection.
  Inside the image, the nmap binary has file capabilities (`setcap`) and the server runs as the non-root user `node`
  (the entrypoint starts as root only to fix the ownership of `/data`, then drops to `node`).
  If the container starts without these capabilities, the application still works in reduced mode
  (TCP connect scans only, `-sT`) and shows this in the GUI.
- **Data volume** (`./data:/data`): holds the database and the XML output of every scan. At every start
  the entrypoint makes it owned by the container user (UID 1000), so it works even if `./data` was created by root.

## Managing the container

```bash
docker compose ps                 # status (includes the health check)
docker compose logs -f            # follow the logs
docker compose stop               # stop
docker compose start              # start again
docker compose restart            # restart
docker compose down               # remove the container (data in ./data is kept)
```

To **update** to a new version of the source code:

```bash
docker compose up -d --build
```

Your tasks and results in `./data` are kept. Runs that were still in progress when the container stopped are
marked as failed at the next startup.

## Changing the nmap version

nmap is compiled from source when the image is built. The version is set by `NMAP_VERSION` in
`docker-compose.yml` (default `7.98`), and the SHA-256 of the official tarball is checked during the build.
To use another version, pass the version and the matching checksum, published at
[nmap.org/dist/sigs](https://nmap.org/dist/sigs/):

```bash
docker compose build --build-arg NMAP_VERSION=7.99 --build-arg NMAP_SHA256=<sha256>
docker compose up -d
```

At startup the application inspects the installed nmap and adapts to it, so nothing is hard-coded:

- the version, shown in **Settings** and saved with every run;
- the available NSE scripts and categories (`nmap --script-help all`);
- which advanced options are supported (`nmap --help`). Unsupported options are hidden;
- whether raw-socket privileges actually work, using a test scan of 127.0.0.1.

### Offline nmap source

If nmap.org is slow or unreachable from the build machine, download `nmap-<version>.tar.bz2` from
[nmap.org/dist](https://nmap.org/dist/) and copy it into the `vendor/` folder. The build then uses that file
instead of downloading it. The SHA-256 is still checked.

## Backup and restore

All data lives in `./data`:

- `nmap-tasks.db`: SQLite database (tasks, runs, results, users);
- `scans/*.xml`: raw nmap output of each run;
- `.jwt-secret`: session secret, if it was generated.

Back up with the container stopped:

```bash
docker compose stop
tar czf nmap-tasks-backup-$(date +%F).tgz data
docker compose start
```

To restore, stop the container, replace `./data` with the content of the archive and start it again
(ownership is fixed automatically at startup).

## Security

- nmap is started without a shell, with an array of arguments.
- Arguments are generated only from a catalog of allowed options. Targets, ports, script names and script
  arguments are validated. Arbitrary flags cannot be passed (`-iL`, `-oN`, `--datadir`, scripts by file path, ...).
- Passwords are stored as scrypt hashes. The session is kept in an httpOnly cookie, and login attempts are rate-limited.
- The size of target networks is limited (`MIN_CIDR_PREFIX`).
- The server process runs as a non-root user. Only the nmap binary has network capabilities.
- If the GUI is reachable from outside the local network, put it behind an HTTPS reverse proxy and set
  `SECURE_COOKIE=true`.

## Languages

The interface is available in **English** (default) and **Italian**. You choose the language from the selector
in the header, on the login page or in **Settings**, and the browser remembers it. Server messages, such as
validation errors and warnings, are translated as well. NSE script descriptions come from nmap and stay in English.

To add a language (e.g. German):

1. create `web/src/i18n/de.ts` and `server/src/i18n/de.ts` by copying the `en.ts` files and translating the values
   (TypeScript reports missing keys; a test checks that the `{...}` placeholders match);
2. register them in `LANGUAGES` (`web/src/i18n/index.tsx`) and `LANGS` (`server/src/i18n/index.ts`);
3. add `'lang.de': 'Deutsch'` to the GUI dictionaries and, for date formatting, `import 'dayjs/locale/de'`.

## Troubleshooting

| Problem | Fix |
|---|---|
| The container exits with a permission error on `/data` | Rebuild the image (`docker compose up -d --build`): the entrypoint fixes the permissions. If you set `user:` in the compose file, run `sudo chown -R 1000:1000 data` yourself |
| The GUI says privileged scans are not available | Check that `cap_add` is in `docker-compose.yml` and that Docker is not in rootless mode, then run `docker compose up -d` |
| Forgot the admin password | Stop the container, move `data/nmap-tasks.db` aside, set `ADMIN_PASSWORD` in `.env` and start again. **This starts with an empty database** |
| The GUI port is already in use | Set another `PORT` in `.env` and run `docker compose up -d` |
| No CVEs in the results | The `vulners` script needs Internet access to `vulners.com`. Also, CVEs need a scan level with service detection (2 or higher) and vulnerability scripts (level 4–5, or scripts selected in advanced mode) |
| The nmap download fails during the build | Use the [offline nmap source](#offline-nmap-source) |
| A level 4–5 scan fails with `sendto in send_ip_packet_sd: sendto(...) => Operation not permitted` | The host's connection-tracking table is full, so the kernel drops nmap's packets. Full-range scans create many entries, and the default limit is low on hosts with little RAM. Check with `cat /proc/sys/net/netfilter/nf_conntrack_count /proc/sys/net/netfilter/nf_conntrack_max` during a scan, or look for `nf_conntrack: table full` in `sudo dmesg`. Raise the limit: `sudo sysctl -w net.netfilter.nf_conntrack_max=262144`, and put `net.netfilter.nf_conntrack_max=262144` in `/etc/sysctl.d/90-nmaptasks.conf` to keep it after a reboot. If the counter stays well below the limit, look for a firewall rule that drops outgoing traffic (`sudo ufw status verbose`, `sudo nft list ruleset`) |
| Two instances on the same host log each other out | Browsers share cookies across ports of the same host name. Open the instances with different host names |

### Installing Docker on Kali Linux

Kali ships Docker in its own repositories. The package is `docker.io`: the `docker` package on Kali is an
unrelated program.

```bash
sudo apt update
sudo apt install -y docker.io docker-compose
sudo systemctl enable docker --now
```

For a more recent version, install Docker CE from the official Docker repository. Kali is based on Debian, but
Docker does not recognize its codename, so the Debian codename (`trixie`) must be set by hand:

```bash
sudo apt update
sudo apt install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian trixie stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable docker --now
```

Check the installation:

```bash
sudo docker run --rm hello-world
sudo docker compose version     # with the Kali package it may be: docker-compose version
```

If only `docker-compose` (with the hyphen) is available, use it in place of `docker compose` in all the commands
of this README.

Use Docker Engine, not Docker Desktop: Docker Desktop does not support `network_mode: host`, so the GUI port
would not be reachable.

### Running Docker as root (`permission denied ... docker.sock`)

The error `permission denied while trying to connect to the docker API at unix:///var/run/docker.sock` means
that the current user is not allowed to talk to the Docker daemon. There are two ways to fix it.

Run every Docker command as root with `sudo`:

```bash
sudo docker compose up -d --build
sudo docker compose ps
sudo docker compose logs -f
```

Or add your user to the `docker` group, so that `sudo` is no longer needed:

```bash
sudo usermod -aG docker $USER
newgrp docker      # applies to this terminal only; log out and in again to apply it everywhere
docker ps          # must work without sudo
```

Members of the `docker` group have root-equivalent access to the host. Add only trusted users.

### Checking the data folder (`EACCES` on `/data`)

The application stores everything in `./data`, next to `docker-compose.yml`. If the folder is not writable by
the container user (UID 1000), the server cannot start. The container keeps restarting and the GUI port does not
answer. This typically happens when `./data` was created by Docker as root and the image is older than the
automatic permission fix.

1. Check that the application answers. Run this on the Docker host itself:

   ```bash
   curl -i http://127.0.0.1:8080/api/health     # expected: HTTP 200 and {"ok":true}
   ```

   `Failed to connect` means the server is not running.

2. Check the container status and its logs:

   ```bash
   docker compose ps                  # "Restarting" or "Exited" = the server stops at startup
   docker compose logs --tail 50
   ```

   The data folder problem shows one of these messages:

   ```text
   Error: EACCES: permission denied, mkdir '/data/scans'
   Data folder /data is not writable by the current user (uid 1000).
   ```

3. Check who owns the folder:

   ```bash
   ls -ldn data       # expected owner: 1000 1000
   ls -ln data        # the files inside must be 1000 1000 too
   ```

4. Fix it. Rebuild the image: the entrypoint fixes the ownership of `./data` at every start.

   ```bash
   docker compose up -d --build
   ```

   If you start the container with a custom `user:` in the compose file, the entrypoint cannot change the owner.
   Fix it by hand and restart:

   ```bash
   sudo chown -R 1000:1000 data
   docker compose restart
   ```

If `curl` answers on the host but the browser does not, the problem is the network, not the data folder. For
example, Kali may run in a virtual machine and the browser on the physical PC. In that case `localhost` is the
PC, not Kali: open `http://<Kali IP>:8080`, with the IP from `ip -4 addr`. With NAT networking, also set up a port
forward to 8080 in the virtual machine settings, or switch to bridged networking.

## Development

With Docker only (no Node.js on the host):

```bash
docker compose -f docker-compose.dev.yml up --build
# GUI with hot reload at http://localhost:5173, API at :8080
```

With Node.js 22 and nmap installed locally:

```bash
npm install
npm run dev        # server (tsx watch) on :8080 + Vite on :5173
npm test           # unit tests (validation, command builder, XML parser, i18n)
npm run typecheck
npm run build      # production build
npm start          # run the production build
```

Project layout:

```
server/src/
  nmap/       option catalog, profiles, validation, command builder, runner/queue, XML parser, nmap detection
  scheduler/  schedules (croner)
  routes/     REST API + Server-Sent Events
  db/         SQLite schema and repositories
  auth/       login and sessions
  i18n/       server message dictionaries (en, it)
web/src/      React GUI (react-bootstrap + Bootstrap 5.3 with the Bootswatch "Lumen" theme, TanStack Query);
              styles.scss builds the theme, i18n/ holds the GUI dictionaries
imgs/         screenshots used in this README
vendor/       optional nmap source tarball for offline builds
scripts/      maintenance scripts (third-party notices)
```

After adding or updating dependencies, regenerate the third-party notices with `npm run notices`.

## License

NmapTasks is designed specifically to run Nmap and parse its results, so it is a *Derivative Work* of Nmap as
defined in Section 3 of the [Nmap Public Source License](https://nmap.org/npsl/) (NPSL). For this reason NmapTasks
is distributed under the **Nmap Public Source License Version 0.95**: see [LICENSE](LICENSE).

In short (the license text is what counts):

- you can use, study, modify and redistribute NmapTasks, including the source code of your changes, under the same license;
- if you make NmapTasks available to other people over a network, the system and its documentation must
  state that it uses the Nmap Security Scanner, with a link to https://nmap.org/. The GUI already shows this notice
  in the footer and on the login page: keep it;
- including NmapTasks or Nmap in a proprietary or commercial product requires a separate license from the Nmap
  Project ([Nmap OEM](https://nmap.org/oem/)).

Nmap itself is not stored in this repository: the Docker build downloads the official source and verifies its
checksum. The image includes Nmap's license at `/opt/nmap/share/doc/nmap/LICENSE`, and NmapTasks' `LICENSE` and
`THIRD-PARTY-NOTICES.md` in `/app`.

## Credits

- [Nmap](https://nmap.org/), the Nmap Security Scanner, by Gordon Lyon and the Nmap Project (NPSL).
- [Fastify](https://fastify.dev/), [better-sqlite3](https://github.com/WiseLibs/better-sqlite3),
  [croner](https://github.com/Hexagon/croner), [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser),
  [node-pty](https://github.com/microsoft/node-pty), [zod](https://zod.dev/) (MIT).
- [React](https://react.dev/), [React Bootstrap](https://react-bootstrap.github.io/), [Bootstrap](https://getbootstrap.com/),
  [Bootswatch](https://bootswatch.com/) "Lumen" theme, [TanStack Query](https://tanstack.com/query),
  [React Router](https://reactrouter.com/), [Tabler Icons](https://tabler.io/icons), [Day.js](https://day.js.org/) (MIT).
- [Source Sans Pro](https://github.com/adobe-fonts/source-sans) font by Adobe (SIL Open Font License 1.1),
  packaged by [Fontsource](https://fontsource.org/).

The full list of dependencies with their licenses is in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

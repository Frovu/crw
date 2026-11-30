
from hvpy import DataSource, queueMovie, getMovieStatus, downloadMovie, save_file
from datetime import datetime, timedelta
from threading import Lock
from concurrent.futures import ThreadPoolExecutor
from enum import StrEnum
from pathlib import Path
import time, subprocess, os, json, traceback
import requests

from data.sun.timestamp_ocr import parse_timestamps
from database import log

SOURCE = StrEnum('SOURCE', ['AIA_193', 'SUVI_195', 'EIT_195', 'LASCO_C2', 'EUVI_A_195'])
STATUS = StrEnum('STATUS', ['MISSING', 'INIT', 'WAITING', 'BUILDING', 'DOWNLOADING', 'PROCESSING', 'TRANSCODING', 'READY'])
MOVIE_WAIT_TIMEOUT = 15 * 60

MOVIES_DIR = os.environ.get('SUN_MOVIES_PATH', 'tmp/SUN')

movies_status: dict[tuple[datetime, SOURCE], STATUS] = {}
movies_lock = Lock()
executor = ThreadPoolExecutor(max_workers=8)

def get_status(date: datetime, source: SOURCE):
	with movies_lock:
		status = movies_status.get((date, source))
	return status

def set_status(date: datetime, source: SOURCE, val: STATUS):
	with movies_lock:
		movies_status[(date, source)] = val

def dir_path(date: datetime):
	return MOVIES_DIR / Path(f'{date.year}/{date.month:02}')

def filename(date: datetime, source: SOURCE, ext='mp4'):
	return Path(f'{str(source).upper()}.{date.date().isoformat()}.{ext}')

def _create_hv_movie(date: datetime, source: SOURCE):
	start_time = time.time()
	is_lasco = source == SOURCE.LASCO_C2
	rdf_settings = ',1,36,1' if is_lasco else ''
	layers = f"[{DataSource[str(source).upper()].value},1,100{rdf_settings}]"

	log.debug('hv: queuing %s movie for %s', source, date.date())
	try:
		movie_id = queueMovie(
			startTime=date.replace(tzinfo=None),
			endTime=date.replace(tzinfo=None) + timedelta(days=1),
			layers=layers,
			imageScale=23 if is_lasco else 2.1,
			frameRate='30',
			x0='0',
			y0='0',
			width='500' if is_lasco else '1000',
			height='500' if is_lasco else '1000',
			events='',
			eventsLabels=False,
		)['id']
	except Exception as e:
		if isinstance(e, requests.exceptions.HTTPError) and e.response is not None:
			try:
				err = e.response.json().get('error')
			except:
				err = str(e)
		else:
			err = str(e)
		log.warning('hv: failed to create %s movie for %s: %s', source, date.date(),  err)
		return None

	while (elapsed := time.time() - start_time) < MOVIE_WAIT_TIMEOUT:
		status_info = getMovieStatus(id=movie_id, format="mp4")
		status = status_info.get("status", 0)
		set_status(date, source, STATUS.WAITING if status == 0 else STATUS.BUILDING)
		if status == 2:
			log.debug('hv: created %s movie for %s', source, date.date())
			return movie_id
		if status == 3:
			log.error('hv: invalid %s movie for %s', source, date.date())
			return None
		time.sleep(3 if elapsed < 60 else 10)

	log.warning('hv: timeout creating %s movie for %s', source, date.date())
	return None

def _prepare_movie(date: datetime, source: SOURCE):
	try:
		start_time = time.time()
		tmp_fname = 'tmp/' / filename(date, source)
		dst_dir = dir_path(date)
		dst_dir.mkdir(exist_ok=True, parents=True)

		if movie_id := _create_hv_movie(date, source):
			set_status(date, source, STATUS.DOWNLOADING)
			movie_bytes = downloadMovie(id=movie_id, format="mp4")
			save_file(movie_bytes, tmp_fname, overwrite=True)
			log.debug('hv: downloaded %s movie for %s', source, date.date())

			set_status(date, source, STATUS.PROCESSING)
			timestamps = parse_timestamps(tmp_fname, str(source).upper())
			with open(dst_dir / filename(date, source, 'json'), 'w') as f:
				json.dump(timestamps, f)
			failed = [t for t in timestamps if t is None]
			if len(failed):
				log.warning("hv: timestamp OCR failed on %s timestamps on %s %s", len(failed), source, date.date())

			set_status(date, source, STATUS.TRANSCODING)
			transcode_movie(tmp_fname, dst_dir / filename(date, source), source)

			log.debug('hv: prepared %s movie for %s w [%s] frames in %s s', source, date.date(), len(timestamps), round(time.time() - start_time, 1))

			tmp_fname.unlink(missing_ok=True)

		with movies_lock:
			del movies_status[(date, source)]
	except:
		log.error('hv: failed on %s %s: %s', source, date.date(), traceback.format_exc())
		with movies_lock:
			del movies_status[(date, source)]

def submit_prepare_movie(date: datetime, source: SOURCE):
	set_status(date, source, STATUS.INIT)
	executor.submit(_prepare_movie, date, source)

def transcode_movie(input_path: Path, output_path: Path, source: SOURCE):
	# 1. eq: deepens dark space (brightness=-0.04), boosts coronal contrast (1.35) & gamma (0.85)
	# 2. unsharp: adds local micro-contrast ("clarity") to coronal loops without harsh halos
	suvi_filter = source == SOURCE.SUVI_195 and (
		"colorlevels=rimin=0.26:gimin=0.16:bimin=0.12,eq=contrast=1.6:brightness=0.31:saturation=0.9,"
	   	"hqdn3d=1.0:1.0:4.0:4.0,"
		"unsharp=5:5:0.8:5:5:0.0"
	)
	euvi_filter = source == SOURCE.EUVI_A_195 and (
		"colorlevels=rimin=0.1:gimin=0.15:bimin=0.1,eq=contrast=1.64:brightness=0.14:saturation=0.75,"
	  	"hqdn3d=1.0:1.0:4.0:4.0,"
		"unsharp=5:5:0.8:5:5:0.0"
	)
	eit_filter = source == SOURCE.EIT_195 and (
		"colorlevels=rimin=0.1:gimin=0.15:bimin=0.1,eq=contrast=1.4:brightness=0.14:saturation=0.7,"
	  	"hqdn3d=1.0:1.0:4.0:4.0,"
		"unsharp=5:5:0.8:5:5:0.0"
	)
	vf_filter = suvi_filter or euvi_filter or eit_filter
	crf = 22 if source == SOURCE.AIA_193 else 26 if source == SOURCE.EUVI_A_195 else 24
	cmd = [
		"ffmpeg", "-y",
		"-i", str(input_path),
		*(["-vf", vf_filter] if vf_filter else []),
		"-c:v", "libx264",
		"-crf", str(crf),			# compression
		"-preset", "slow",			# Better compression efficiency for static web assets
		"-tune", "grain" if source == SOURCE.LASCO_C2 else "film",	# Prevents H.264 from smoothing out fine RDF texture
		"-g", "30",					# Keyframe every 30 frames for snappy JS scrubbing
		"-pix_fmt", "yuv420p",	 	# Universal browser support (Safari, Chrome, Firefox)
		"-movflags", "+faststart",	# Moves metadata to file start for instant web playback
		"-an",						# Strips unused audio track
		str(output_path)
	]
	subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

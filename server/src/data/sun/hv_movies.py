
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
executor = ThreadPoolExecutor(max_workers=12)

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

def _prepare_movie(date: datetime, source: SOURCE, try_tmp=True):
	start_time = time.time()
	tmp_fname = 'tmp/' / filename(date, source)
	dst_dir = dir_path(date)
	try:
		dst_dir.mkdir(exist_ok=True, parents=True)

		if try_tmp and tmp_fname.exists():
			log.debug('hv: trying from tmp %s %s', source, date.date())
		elif movie_id := _create_hv_movie(date, source):
			set_status(date, source, STATUS.DOWNLOADING)
			movie_bytes = downloadMovie(id=movie_id, format="mp4")
			save_file(movie_bytes, tmp_fname, overwrite=True)
			log.debug('hv: downloaded %s movie for %s', source, date.date())
		else:
			return

		set_status(date, source, STATUS.PROCESSING)
		# timestamps = [1764547245, 1764547485, 1764547725, 1764547965, 1764548205, 1764548445, 1764548685, 1764548925, 1764549165, 1764549645, 1764549885, 1764550125, 1764550365, 1764550605, 1764550795, 1764551035, 1764551135, 1764551445, 1764551685, 1764551995, 1764552285, 1764552525, 1764552645, 1764552886, 1764553196, 1764553726, 1764553846, 1764554086, 1764554396, 1764554636, 1764554736, 1764555046, 1764555356, 1764555596, 1764555836, 1764555936, 1764556246, 1764556556, 1764556796, 1764557036, 1764557136, 1764557446, 1764557996, 1764558236, 1764558336, 1764558646, 1764558956, 1764559246, 1764559536, 1764559846, 1764560156, 1764560446, 1764560736, 1764561046, 1764561356, 1764561646, 1764561936, 1764562246, 1764562556, 1764563136, 1764563446, 1764563756, 1764564046, 1764564336, 1764564646, 1764564956, 1764565246, 1764565536, 1764565846, 1764566156, 1764566446, 1764566736, 1764567046, 1764567356, 1764567646, 1764568246, 1764568556, 1764568846, 1764569136, 1764569446, 1764569756, 1764570046, 1764570336, 1764570646, 1764570956, 1764571246, 1764571536, 1764571846, 1764572156, 1764572446, 1764572736, 1764573046, 1764573646, 1764573936, 1764574246, 1764574556, 1764574846, 1764575136, 1764575446, 1764575756, 1764576046, 1764576336, 1764576646, 1764576956, 1764577246, 1764577536, 1764577846, 1764578156, 1764578446, 1764579046, 1764579356, 1764579647, 1764579937, 1764580247, 1764580557, 1764580847, 1764581137, 1764581447, 1764581757, 1764582047, 1764582337, 1764582647, 1764582957, 1764583247, 1764583537, 1764584157, 1764584447, 1764584737, 1764585047, 1764585357, 1764585647, 1764585937, 1764586247, 1764586557, 1764586847, 1764587087, 1764587207, 1764587447, 1764587757, 1764588047, 1764588287, 1764588407, 1764588957, 1764589247, 1764589487, 1764589607, 1764589847, 1764590157, 1764590447, 1764590687, 1764590807, 1764591117, 1764591357, 1764591647, 1764591887, 1764592007, 1764592247, 1764592557, 1764592847, 1764593207, 1764593447, 1764593757, 1764593997, 1764594097, 1764594407, 1764594717, 1764594957, 1764595197, 1764595297, 1764595607, 1764595917, 1764596157, 1764596397, 1764596497, 1764596807, 1764597357, 1764597597, 1764597697, 1764598007, 1764598317, 1764598557, 1764598797, 1764598897, 1764599207, 1764599517, 1764599757, 1764599997, 1764600097, 1764600407, 1764600717, 1764600957, 1764601197, 1764601607, 1764601917, 1764602207, 1764602497, 1764602807, 1764603117, 1764603407, 1764603697, 1764604007, 1764604317, 1764604607, 1764604897, 1764605207, 1764605517, 1764605807, 1764606097, 1764606407, 1764607008, 1764607298, 1764607608, 1764607918, 1764608208, 1764608498, 1764608808, 1764609118, 1764609408, 1764609698, 1764610008, 1764610318, 1764610608, 1764610898, 1764611138, 1764611278, 1764611808, 1764612098, 1764612408, 1764612718, 1764613008, 1764613298, 1764613608, 1764613918, 1764614208, 1764614498, 1764614808, 1764615118, 1764615408, 1764615698, 1764616008, 1764616318, 1764616608, 1764617208, 1764617518, 1764617808, 1764618098, 1764618408, 1764618718, 1764619008, 1764619298, 1764619608, 1764619918, 1764620208, 1764620498, 1764620808, 1764621118, 1764621408, 1764621698, 1764622008, 1764622608, 1764622898, 1764623208, 1764623518, 1764623808, 1764624098, 1764624408, 1764624718, 1764625008, 1764625298, 1764625608, 1764625918, 1764626208, 1764626448, 1764626568, 1764626808, 1764627408, 1764627698, 1764628008, 1764628318, 1764628608, 1764628848, 1764628968, 1764629208, 1764629518, 1764629808, 1764630048, 1764630168, 1764630408, 1764630648, 1764630768, 1764631008, 1764631248, 1764631608, 1764631918, 1764632208, 1764632448, 1764632568, 1764632808, 1764633118, 1764633408]
		timestamps = parse_timestamps(date, tmp_fname, str(source).upper())
		failed = [t for t in timestamps if t is None]
		if len(failed):
			log.warning("hv: timestamp OCR failed on %s timestamps on %s %s", len(failed), source, date.date())

		set_status(date, source, STATUS.TRANSCODING)
		transcode_movie(tmp_fname, dst_dir / filename(date, source), source, timestamps)

		log.debug('hv: prepared %s movie for %s w [%s] frames in %s s', source, date.date(), len(timestamps), round(time.time() - start_time, 1))

			# if tmp_fname: tmp_fname.unlink(missing_ok=True)
	except:
		log.error('hv: failed on %s %s: %s', source, date.date(), traceback.format_exc())
		# if try_tmp:
		# 	set_status(date, source, STATUS.INIT)
		# 	_prepare_movie(date, source, False)
	finally:
		with movies_lock:
			if (date, source) in movies_status:
				del movies_status[(date, source)]

def submit_prepare_movie(date: datetime, source: SOURCE):
	set_status(date, source, STATUS.INIT)
	executor.submit(_prepare_movie, date, source)

def transcode_movie(input_path: Path, output_path: Path, source: SOURCE, timestamps):
	vf_filter = {
		SOURCE.SUVI_195: (
			"colorlevels=rimin=0.33:gimin=0.17:bimin=0.03,"
			"eq=gamma=1.5:saturation=1,"
			"curves=all='0.05/0 0.11/0.06 0.15/0.15 0.2/0.22 0.3/0.38 0.48/0.66 0.65/0.9 0.85/1',colorbalance=bh=0.15:gh=0"
			),
		SOURCE.EUVI_A_195 : (
			"colorlevels=rimin=0.1:gimin=0.15:bimin=0.1,eq=contrast=1.64:brightness=0.14:saturation=0.75,"
			"unsharp=5:5:0.8:5:5:0.0"
		),
		SOURCE.EIT_195 : (
			"colorlevels=rimin=0.1:gimin=0.15:bimin=0.1,eq=contrast=1.4:brightness=0.14:saturation=0.7,"
			"unsharp=5:5:0.8:5:5:0.0"
		),
		SOURCE.AIA_193: (
			"curves=all='0/0 0.15/0.14 0.3/0.3 0.55/0.58 0.6/0.64 0.9/0.93 1/1',colorbalance=bh=0.28:gh=0.11,"
			"colorlevels=rimin=0.03,eq=contrast=1.12:gamma=1.3:saturation=1.08"
		)
	}.get(source)
	crf = 23 if source == SOURCE.AIA_193 else 26 if source == SOURCE.EUVI_A_195 else 24
	cmd = [
		"ffmpeg", "-y",
		"-i", str(input_path),
		*(["-vf", vf_filter] if vf_filter else []),
		"-c:v", "libx264",
		"-crf", str(crf),			# compression
		"-preset", "slow",			# Better compression efficiency for static web assets
		"-tune", "grain" if source == SOURCE.LASCO_C2 else "film",	# Prevents H.264 from smoothing out fine RDF texture
		"-g", "30",	"-sc_threshold", "0",	# Keyframes
		"-pix_fmt", "yuv420p",	 	# Universal browser support (Safari, Chrome, Firefox)
		"-movflags", "frag_keyframe+empty_moov+default_base_moof+negative_cts_offsets", # support mdeia source extension
		"-metadata", f"comment={json.dumps(timestamps, separators=(',', ':'))}"
		"-an",					
		str(output_path)
	]
	subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

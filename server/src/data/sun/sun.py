from data.sun.hv_movies import SOURCE, STATUS, get_status, dir_path, filename, submit_prepare_movie
from datetime import datetime, timezone, timedelta
from database import log

def get(t_from: int, t_to: int):
	time = []
	result = { s: [] for s in SOURCE }
	date = datetime.fromtimestamp(t_from // 86400 * 86400, timezone.utc)
	while date.timestamp() < t_to:
		time.append(int(date.timestamp()))
		for source in SOURCE:
			if (status := get_status(date, source)) is not None:
				result[source].append(status)
			elif (dir_path(date) / filename(date, source)).exists():
				result[source].append(STATUS.READY)
			else:
				result[source].append(STATUS.MISSING)
		date += timedelta(days=1)

	return { 'time': time, **{str(s).upper(): result[s] for s in result} }

def obtain(t_from: int, t_to: int, sources: list[SOURCE], overwrite=False):
	date = datetime.fromtimestamp(t_from // 86400 * 86400, timezone.utc)
	cnt = 0
	while date.timestamp() < t_to:
		for source in sources:
			if get_status(date, source) is not None:
				continue
			elif (dir_path(date) / filename(date, source)).exists() and not overwrite:
				continue
			else:
				submit_prepare_movie(date, source)
				cnt += 1
		date += timedelta(days=1)

	log.debug('hv: submited %s movie jobs', cnt)
	return 'OK'
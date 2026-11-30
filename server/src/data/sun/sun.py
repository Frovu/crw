from data.sun.hv_movies import SOURCE, STATUS, get_queue, dir_path, filename
from datetime import datetime, timezone, timedelta

def get(t_from: int, t_to: int):
	time = []
	result = { s: [] for s in SOURCE }
	date = datetime.fromtimestamp(t_from // 86400 * 86400, timezone.utc)
	while date.timestamp() < t_to:
		time.append(int(date.timestamp()))
		for source in SOURCE:
			if (status := get_queue((date, source))) is not None:
				result[source].append(status)
			elif (dir_path(date) / filename(date, source)).exists():
				result[source].append(STATUS.READY)
			else:
				result[source].append(STATUS.MISSING)
		date += timedelta(days=1)

	return { 'time': time, **{str(s).upper(): result[s] for s in result} }

def obtain(t_from: int, t_to: int, sources: list[SOURCE]):
	pass
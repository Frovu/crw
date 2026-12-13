from flask import Blueprint, request, send_from_directory
from datetime import datetime, timezone

import data.omni.query as omni
from data import particles_and_xrays
from data.sun import sun
from routers.utils import route_shielded, require_role, msg

bp = Blueprint('omni', __name__, url_prefix='/api/omni')

@bp.route('', methods=['GET'])
@route_shielded
def get_result():
	t_from = int(request.args.get('from', 0))
	t_to = int(request.args.get('to', 86400))
	query = request.args.get('query', 'sw_speed,imf_scalar')
	res, fields = omni.select((t_from, t_to), query.split(','), realtime=True)
	return { 'fields': fields, 'rows': res.tolist() }

@bp.route('/particles', methods=['GET'])
@route_shielded
def get_part():
	t_from = int(request.args.get('from', 0))
	t_to = int(request.args.get('to', 86400))
	query = request.args.get('query', '').split(',')
	res, fields = particles_and_xrays.fetch('particles', t_from, t_to, query)
	return { 'fields': fields, 'rows': res }

@bp.route('/xrays', methods=['GET'])
@route_shielded
def get_xra():
	t_from = int(request.args.get('from', 0))
	t_to = int(request.args.get('to', 86400))
	res, fields = particles_and_xrays.fetch('xrays', t_from, t_to)
	return { 'fields': fields, 'rows': res }

@bp.route('/ensure', methods=['POST'])
@require_role('operator')
@route_shielded
def ensure_trust():
	t_from = request.json.get('from')
	t_to = request.json.get('to')
	return omni.ensure_prepared((t_from, t_to), trust=True)

@bp.route('/ensure', methods=['GET'])
@route_shielded
def ensure():
	t_from = int(request.args.get('from', ''))
	t_to = int(request.args.get('to', ''))
	if t_to < t_from:
		raise ValueError('Negative interval')
	return omni.ensure_prepared((t_from, t_to))

@bp.route('/upload', methods=['POST'])
@require_role('operator')
@route_shielded
def upload():
	data = request.json['rows']
	var = request.json['variable']
	omni.insert(var, data)
	return msg('OK')

@bp.route('/obtain', methods=['POST'])
@require_role('operator')
@route_shielded
def obtain():
	t_from = int(request.json.get('from'))
	t_to = int(request.json.get('to'))
	source = omni.SOURCE(str(request.json.get('source')).lower())
	group_names = str(request.json.get('groups')).lower().split(',')
	groups = [omni.GROUP(g) for g in group_names]
	overwrite = request.json.get('overwrite', False)

	count = omni.obtain((t_from, t_to), groups, source, overwrite=overwrite)
	return msg(f'Upserted [{count} h] from {str(source.value).upper()}')

@bp.route('/bulk_obtain', methods=['POST'])
@require_role('operator')
@route_shielded
def bulk_obtain():
	group = omni.GROUP(request.json.get('group', '').lower())

	omni.bulk_obtain(group)
	return msg('OK')

@bp.route('/remove', methods=['POST'])
@require_role('operator')
@route_shielded
def remove():
	t_from = int(request.json.get('from'))
	t_to = int(request.json.get('to'))
	group_names = str(request.json.get('groups')).lower().split(',')
	groups = [omni.GROUP(g) for g in group_names]

	count = omni.remove((t_from, t_to), groups)
	return msg(f'Removed [{count}] hour{"s" if count == 1 else ""} of ' + ','.join([str(g.value).upper() for g in groups]))


@bp.route('/sun/coverage', methods=['GET'])
@route_shielded
def _sun_cov_get():
	t_from = int(request.args.get('from', 0))
	t_to = int(request.args.get('to', 0))
	return sun.get(t_from, t_to)

@bp.route('/sun/coverage', methods=['POST'])
@require_role('operator')
@route_shielded
def _sun_cov_post():
	t_from = int(request.json.get('from', 0))
	t_to = int(request.json.get('to', 0))
	sources = request.json.get('sources', ['AIA_193'])
	overwrite = request.json.get('overwrite', False)
	if t_to - t_from > 86400 * 400:
		raise ValueError('Interval too large')
	sources = [sun.SOURCE(s.lower()) for s in sources]
	return sun.obtain(t_from, t_to, sources, overwrite)

@bp.route("/sun", methods=['GET'])
@route_shielded
def serve_video():
	time = int(request.args.get('time', 0))
	date = datetime.fromtimestamp(time, timezone.utc)
	source = sun.SOURCE(str(request.args.get('source')).lower())
	return send_from_directory(sun.dir_path(date), sun.filename(date, source), mimetype="video/mp4")
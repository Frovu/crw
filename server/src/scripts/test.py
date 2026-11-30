
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../'))
import logging

formatter = logging.Formatter('%(asctime)s/%(levelname)s: %(message)s')
sh = logging.StreamHandler()
sh.setFormatter(formatter)

logger = logging.getLogger('crw')
logger.handlers = [ sh ]
logger.setLevel(logging.DEBUG)
logger.propagate = False

import data.sun.hv_movies as movies
from datetime import datetime 

if __name__ == '__main__':
	movies.prepare_movies([(datetime(2005, 12, 1, 0, 0), movies.SOURCE.EIT_195)])
	movies.prepare_movies([(datetime(2003, 10, 28, 0, 0), movies.SOURCE.EIT_195)])
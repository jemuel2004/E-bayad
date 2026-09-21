import logging


def configure_logging() -> None:
    """Single place that sets up timestamped logging for the app. Without
    this, `logger.exception(...)` calls (e.g. in exceptions.py) print with
    no timestamp and are hard to correlate with "when did MySQL go down."
    """
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s")
    )

    logger = logging.getLogger("ebayad")
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
    logger.propagate = False

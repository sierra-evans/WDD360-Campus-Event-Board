module.exports = (err, req, res, next) => {
    console.error(err.stack || err); // not err itself: that can log the request body, including a passcode
    const status = err.name === 'ValidationError' ? 400 : err.status || 500;
    res.status(status).json({ error: status < 500 ? err.message : 'Server error' });
};
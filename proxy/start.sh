#!/bin/bash

# Start the proxy server in the background
node /app/proxy/dist/index.js &
PROXY_PID=$!

# Wait for proxy to start
echo "Waiting for proxy server to start..."
sleep 5

# Start the basic-example server
cd /app/examples/basic-example && npm run start

# Clean up
kill $PROXY_PID

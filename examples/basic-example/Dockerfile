# Use the official Bun image as base
FROM oven/bun:1.1.29 AS base

# Set the working directory
WORKDIR /app

# Copy package.json and pnpm-lock.yaml
COPY package.json ./

# Install dependencies
RUN bun install

# Copy the rest of the application code
COPY . .

# Expose port 3000
EXPOSE 3000

# Set environment variables
ENV NODE_ENV production

# Start the server
CMD ["bun", "run", "server/server.ts"]
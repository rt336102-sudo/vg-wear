
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
RUN mkdir -p /app/public
COPY index.html style.css app.js admin.html admin.css admin.js ./public/
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
CMD ["npm", "start"]


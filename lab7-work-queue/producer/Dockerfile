FROM node:22-alpine

WORKDIR /app

COPY producer.js .

ENV MEDIA_PATH=/media
ENV PORT=8080

EXPOSE 8080

CMD ["node", "producer.js"]

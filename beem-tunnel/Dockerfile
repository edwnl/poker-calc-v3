FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY main.go .
RUN CGO_ENABLED=0 go build -mod=readonly -o /relay .

FROM scratch
COPY --from=build /relay /relay
USER 65532:65532
ENTRYPOINT ["/relay"]

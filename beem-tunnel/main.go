// Forward TLS unchanged. Only WireGuard's UDP socket uses the host network.
package main

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"io"
	"log"
	"net"
	"net/netip"
	"os"
	"time"

	"golang.zx2c4.com/wireguard/conn"
	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

func key(name string) string {
	b, err := base64.StdEncoding.DecodeString(os.Getenv(name))
	if err != nil || len(b) != 32 {
		log.Fatal("Invalid ", name)
	}
	return hex.EncodeToString(b)
}

func main() {
	if os.Getenv("BEEM_WG_PRIVATE_KEY") == "" {
		log.Print("Beem tunnel disabled")
		return
	}
	local, e1 := netip.ParseAddr(os.Getenv("BEEM_WG_ADDRESS"))
	dns, e2 := netip.ParseAddr(os.Getenv("BEEM_WG_DNS"))
	peer, e3 := netip.ParseAddrPort(os.Getenv("BEEM_WG_ENDPOINT"))
	if e1 != nil || e2 != nil || e3 != nil || !local.Is4() || !dns.Is4() {
		log.Fatal("Invalid WireGuard addresses")
	}
	tun, stack, err := netstack.CreateNetTUN([]netip.Addr{local}, []netip.Addr{dns}, 1280)
	if err != nil {
		log.Fatal("Cannot initialize tunnel")
	}
	wg := device.NewDevice(tun, conn.NewDefaultBind(), device.NewLogger(device.LogLevelSilent, ""))
	defer wg.Close()
	config := "private_key=" + key("BEEM_WG_PRIVATE_KEY") + "\npublic_key=" + key("BEEM_WG_PUBLIC_KEY") + "\nendpoint=" + peer.String() + "\nallowed_ip=0.0.0.0/0\n"
	if wg.IpcSet(config) != nil || wg.Up() != nil {
		log.Fatal("Cannot configure WireGuard")
	}
	listener, err := net.Listen("tcp", ":8443")
	if err != nil {
		log.Fatal(err)
	}
	for {
		client, err := listener.Accept()
		if err != nil {
			log.Fatal(err)
		}
		go relay(client, stack)
	}
}

func relay(client net.Conn, stack *netstack.Net) {
	defer client.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	upstream, err := stack.DialContext(ctx, "tcp4", "coopers.letspay.com.au:443")
	if err != nil {
		return
	}
	defer upstream.Close()
	deadline := time.Now().Add(30 * time.Second)
	client.SetDeadline(deadline)
	upstream.SetDeadline(deadline)
	go func() { io.Copy(upstream, client); upstream.Close() }()
	io.Copy(client, upstream)
}

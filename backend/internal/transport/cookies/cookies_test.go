package cookies

import "testing"

func TestAttributes(t *testing.T) {
	for got, want := range map[string]string{
		SetSession("token").String(): "__Host-holos_session=token; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax",
		ClearSession().String():      "__Host-holos_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
		SetLogin("state").String():   "__Host-holos_login=state; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax",
		ClearLogin().String():        "__Host-holos_login=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
	} {
		if got != want {
			t.Errorf("got  %s\nwant %s", got, want)
		}
	}
}

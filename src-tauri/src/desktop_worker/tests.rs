use super::input::{map_key_to_scan_code, map_pointer_events, parse_rdp_input};
use super::runtime_connection::WorkerCliprdrBackend;
use super::{
    kind_label, CliprdrBackendEvent, DesktopWorkerCli, DesktopWorkerLoopState, RdpWorkerCommand,
    RdpWorkerInputEvent, DESKTOP_WORKER_ID_FLAG, DESKTOP_WORKER_MODE_FLAG,
    DESKTOP_WORKER_PROTOCOL_FLAG, DESKTOP_WORKER_SESSION_ID_FLAG, DESKTOP_WORKER_TRANSPORT_LABEL,
};
use crate::protocols::shared::desktop::{
    DesktopWorkerEnvelope, DesktopWorkerEnvelopeKind, DesktopWorkerHealthSnapshot,
    DesktopWorkerHello,
};

#[test]
fn parse_returns_none_for_normal_app_mode() {
    assert_eq!(
        DesktopWorkerCli::parse(["--help".to_string()]).unwrap(),
        None
    );
}

#[test]
fn parse_recognizes_worker_mode_and_defaults_worker_id() {
    let cli = DesktopWorkerCli::parse([
        DESKTOP_WORKER_MODE_FLAG.to_string(),
        DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
        "session-a".to_string(),
        DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
        "vnc".to_string(),
    ])
    .unwrap()
    .unwrap();

    assert_eq!(cli.session_id, "session-a");
    assert_eq!(cli.protocol, "vnc");
    assert!(!cli.worker_id.is_empty());
}

#[test]
fn parse_rejects_unknown_protocol() {
    let error = DesktopWorkerCli::parse([
        DESKTOP_WORKER_MODE_FLAG.to_string(),
        DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
        "session-a".to_string(),
        DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
        "ssh".to_string(),
    ])
    .unwrap_err();

    assert!(error.contains("Unsupported desktop worker protocol"));
}

#[test]
fn hello_and_health_payloads_use_expected_transport_metadata() {
    let cli = DesktopWorkerCli::parse([
        DESKTOP_WORKER_MODE_FLAG.to_string(),
        DESKTOP_WORKER_SESSION_ID_FLAG.to_string(),
        "session-a".to_string(),
        DESKTOP_WORKER_PROTOCOL_FLAG.to_string(),
        "rdp".to_string(),
        DESKTOP_WORKER_ID_FLAG.to_string(),
        "worker-a".to_string(),
    ])
    .unwrap()
    .unwrap();
    let state = DesktopWorkerLoopState::new(cli, None);

    let hello_payload: DesktopWorkerHello = state.hello_envelope().parse_payload().unwrap();
    let health_payload: DesktopWorkerHealthSnapshot =
        state.health_envelope().parse_payload().unwrap();

    assert_eq!(hello_payload.worker_id, "worker-a");
    assert_eq!(hello_payload.protocol, "rdp");
    assert_eq!(hello_payload.transport, DESKTOP_WORKER_TRANSPORT_LABEL);
    assert_eq!(health_payload.queue_depth, 0);
    assert_eq!(health_payload.dropped_frames, 0);
    assert_eq!(health_payload.restart_count, 0);
}

#[test]
fn handle_control_request_returns_ack_and_health() {
    let state = DesktopWorkerLoopState::new(
        DesktopWorkerCli {
            session_id: "session-a".to_string(),
            protocol: "vnc".to_string(),
            worker_id: "worker-a".to_string(),
        },
        None,
    );
    let request = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::AttachViewer, "session-a")
        .with_request_id(7);

    let step = state.handle_envelope(request);

    assert!(step.keep_running);
    assert_eq!(step.outgoing.len(), 2);
    assert_eq!(step.outgoing[0].kind, DesktopWorkerEnvelopeKind::Ack);
    assert_eq!(step.outgoing[0].request_id, Some(7));
    assert_eq!(step.outgoing[1].kind, DesktopWorkerEnvelopeKind::Health);
}

#[test]
fn handle_close_request_stops_worker_loop() {
    let state = DesktopWorkerLoopState::new(
        DesktopWorkerCli {
            session_id: "session-a".to_string(),
            protocol: "vnc".to_string(),
            worker_id: "worker-a".to_string(),
        },
        None,
    );
    let request = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::CloseSession, "session-a")
        .with_request_id(11);

    let step = state.handle_envelope(request);

    assert!(!step.keep_running);
    assert_eq!(step.outgoing.len(), 1);
    assert_eq!(step.outgoing[0].kind, DesktopWorkerEnvelopeKind::Ack);
    assert_eq!(step.outgoing[0].request_id, Some(11));
}

#[test]
fn handle_mismatched_session_returns_error() {
    let state = DesktopWorkerLoopState::new(
        DesktopWorkerCli {
            session_id: "session-a".to_string(),
            protocol: "vnc".to_string(),
            worker_id: "worker-a".to_string(),
        },
        None,
    );

    let step = state.handle_envelope(DesktopWorkerEnvelope::new(
        DesktopWorkerEnvelopeKind::Refresh,
        "session-b",
    ));

    assert!(step.keep_running);
    assert_eq!(step.outgoing.len(), 1);
    assert_eq!(step.outgoing[0].kind, DesktopWorkerEnvelopeKind::Error);
    assert!(step.outgoing[0]
        .message
        .as_deref()
        .unwrap_or_default()
        .contains("session mismatch"));
}

#[test]
fn kind_labels_remain_stable_for_stdio_contract() {
    assert_eq!(
        kind_label(DesktopWorkerEnvelopeKind::ConfigureSession),
        "configure-session"
    );
    assert_eq!(
        kind_label(DesktopWorkerEnvelopeKind::FrameReady),
        "frame-ready"
    );
    assert_eq!(
        kind_label(DesktopWorkerEnvelopeKind::FramePayload),
        "frame-payload"
    );
    assert_eq!(
        kind_label(DesktopWorkerEnvelopeKind::Clipboard),
        "clipboard"
    );
}

#[test]
fn attach_viewer_resumes_rdp_and_requests_refresh() {
    let (tx, rx) = std::sync::mpsc::channel();
    let state = DesktopWorkerLoopState::new(
        DesktopWorkerCli {
            session_id: "session-a".to_string(),
            protocol: "rdp".to_string(),
            worker_id: "worker-a".to_string(),
        },
        Some(tx),
    );
    let request = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::AttachViewer, "session-a");

    let _ = state.handle_envelope(request);

    assert_eq!(rx.recv().unwrap(), RdpWorkerCommand::Pause(false));
    assert_eq!(rx.recv().unwrap(), RdpWorkerCommand::Refresh);
}

#[test]
fn detach_viewer_pauses_rdp_stream() {
    let (tx, rx) = std::sync::mpsc::channel();
    let state = DesktopWorkerLoopState::new(
        DesktopWorkerCli {
            session_id: "session-a".to_string(),
            protocol: "rdp".to_string(),
            worker_id: "worker-a".to_string(),
        },
        Some(tx),
    );
    let request = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::DetachViewer, "session-a");

    let _ = state.handle_envelope(request);

    assert_eq!(rx.recv().unwrap(), RdpWorkerCommand::Pause(true));
}

#[test]
fn cliprdr_backend_advertises_local_formats_once() {
    let (tx, rx) = std::sync::mpsc::channel();
    let mut backend = WorkerCliprdrBackend::new(tx, true);

    <WorkerCliprdrBackend as ironrdp::cliprdr::backend::CliprdrBackend>::on_request_format_list(
        &mut backend,
    );
    <WorkerCliprdrBackend as ironrdp::cliprdr::backend::CliprdrBackend>::on_request_format_list(
        &mut backend,
    );

    assert_eq!(rx.recv().unwrap(), CliprdrBackendEvent::RequestFormatList);
    assert!(rx.try_recv().is_err());
}

#[test]
fn parse_rdp_input_recognizes_pointer_and_key_and_clipboard() {
    let pointer = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
        .with_message("pointer:10:20:buttons=3");
    let pointer_with_extra_bits =
        DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
            .with_message("pointer:10:20:buttons=255");
    let key = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
        .with_message("key:down:Enter");
    let invalid_key_state =
        DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
            .with_message("key:hold:Enter");
    let clipboard = DesktopWorkerEnvelope::new(DesktopWorkerEnvelopeKind::Input, "session-a")
        .with_message("clipboard sync")
        .with_payload(
            &crate::protocols::shared::desktop::DesktopWorkerClipboardPayload {
                text: Some("hello".to_string()),
            },
        )
        .unwrap();

    assert_eq!(
        parse_rdp_input(&pointer),
        Some(RdpWorkerInputEvent::Pointer {
            x: 10,
            y: 20,
            buttons: 3,
        })
    );
    assert_eq!(
        parse_rdp_input(&pointer_with_extra_bits),
        Some(RdpWorkerInputEvent::Pointer {
            x: 10,
            y: 20,
            buttons: 7,
        })
    );
    assert_eq!(
        parse_rdp_input(&key),
        Some(RdpWorkerInputEvent::Key {
            key: "Enter".to_string(),
            down: true,
        })
    );
    assert_eq!(parse_rdp_input(&invalid_key_state), None);
    assert_eq!(
        parse_rdp_input(&clipboard),
        Some(RdpWorkerInputEvent::Clipboard {
            text: Some("hello".to_string()),
        })
    );
}

#[test]
fn pointer_mapping_emits_move_and_button_transitions() {
    let events = map_pointer_events(0, 1, 100, 200);
    assert_eq!(events.len(), 2);
    match &events[0] {
        ironrdp::pdu::input::fast_path::FastPathInputEvent::MouseEvent(pdu) => {
            assert_eq!(pdu.x_position, 100);
            assert_eq!(pdu.y_position, 200);
            assert_eq!(pdu.flags, ironrdp::pdu::input::mouse::PointerFlags::MOVE);
        }
        _ => panic!("expected mouse move event"),
    }
    match &events[1] {
        ironrdp::pdu::input::fast_path::FastPathInputEvent::MouseEvent(pdu) => {
            assert!(pdu
                .flags
                .contains(ironrdp::pdu::input::mouse::PointerFlags::LEFT_BUTTON));
            assert!(pdu
                .flags
                .contains(ironrdp::pdu::input::mouse::PointerFlags::DOWN));
        }
        _ => panic!("expected button transition event"),
    }
}

#[test]
fn key_mapping_covers_known_and_unknown_keys() {
    assert_eq!(map_key_to_scan_code("a"), Some((0x1E, false)));
    assert_eq!(map_key_to_scan_code("Enter"), Some((0x1C, false)));
    assert_eq!(map_key_to_scan_code("ControlRight"), Some((0x1D, true)));
    assert_eq!(map_key_to_scan_code("NoSuchKey"), None);
}

use std::sync::Arc;

use tokio::signal;
use tracing::{error, info};
use tracing_subscriber::EnvFilter;

use trace_consumer::{
    ClickHouseClientSink, ConsumerConfig, build_clickhouse_client, build_kafka_consumer,
    run_consumer,
};

#[tokio::main]
async fn main() {
    init_tracing();

    let config = match ConsumerConfig::from_env() {
        Ok(cfg) => cfg,
        Err(err) => {
            error!(error = %err, "failed to load trace-consumer configuration");
            std::process::exit(1);
        }
    };

    let consumer = match build_kafka_consumer(&config) {
        Ok(consumer) => consumer,
        Err(err) => {
            error!(error = %err, "failed to initialize Kafka consumer");
            std::process::exit(1);
        }
    };

    let client = build_clickhouse_client(&config);
    let sink = Arc::new(ClickHouseClientSink::new(client));

    if let Err(err) = run_consumer(config, consumer, sink, shutdown_signal()).await {
        error!(error = %err, "trace-consumer terminated with error");
        std::process::exit(1);
    }
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .json()
        .init();
}

async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(err) = signal::ctrl_c().await {
            error!(error = %err, "failed to install Ctrl+C handler");
        }
    };

    #[cfg(unix)]
    let terminate = async {
        match signal::unix::signal(signal::unix::SignalKind::terminate()) {
            Ok(mut sigterm) => {
                sigterm.recv().await;
            }
            Err(err) => {
                error!(error = %err, "failed to install SIGTERM handler");
            }
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    info!("shutdown signal received");
}
